import React, { useState, useEffect, useCallback, useMemo, lazy, Suspense } from "react";
import { supabase } from "./supabase";
import { marquerEcritureConfig, estEchoConfigLocal } from "./configSync";
import { lienAuthInitial, modeMotDePasse, consommerLienAuth } from "./authLien.mjs";
import { markDirty, markClean } from "./pwa";
import { chargerChantiers, sauverChantiers, sauverOperations, abonnerChantiersOperations } from "./Renovation/chantiersDonnees";
import { filtrerChantiersActifs } from "./Renovation/chantierActif";
import { THEMES, DEFAULT_OUVRIERS, getWeekId, getCurrentWeek, LOGO_GROUPE_H, LOGO_RENO_H, LOGO_INVEST_H, LOGO_PLAN_H, LOGO_ENERGIE_H, getBranchAccent, loginEmailFromIdentifiant, normalizeBranches, branchesEffectives, aAccesProferoPlan, BRANCHE_PLAN, aAccesProferoEnergie, BRANCHE_ENERGIE } from "./constants";
import { EVT_OUVRIR_PLAN_BIEN } from "./espacesPortail.mjs";
import { chantiersDeLEspace, idsChantiersHorsEspace, reintegrerChantiersMasques, bandeauEspaceChantiers, explicationChantierHorsEspace } from "./energieChantiers.js";
import { LayoutGrid, Sun, Moon, LogOut, Lock, Smartphone } from "lucide-react";
import { Icon } from "./ui";
// Comptes externes (clients du portail, sous-traitants) : jamais d'écran collaborateur
// (projet « Chantiers sous-traités », tâche 12). Voir src/SousTraitant/routageSousTraitant.js.
import { destinationExterne } from "./SousTraitant/routageSousTraitant";
import { DESTINATION_INDETERMINEE } from "./SousTraitant/espaceSousTraitantVue.mjs";
// Police de l'espace client (Manrope, servie par l'application) : déclarée ici pour l'aperçu « Voir comme le
// client » et les cartes du portail montrées au bureau. Déclaration seule : aucun écran du bureau ne l'utilise,
// le navigateur ne la télécharge que si un écran du portail est affiché.
import "./Portail/polices";

// ─── COMPOSANT "ACCÈS REFUSÉ" ────────────────────────────────────────────────
function AccesRefuse({ T, page }) {
  const t = T || {};
  return (
    <div style={{
      flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
      flexDirection: "column", gap: 14, padding: 40, color: t.textMuted || "#888",
      background: t.bg || "#1e2128", textAlign: "center",
    }}>
      <div style={{
        width: 64, height: 64, borderRadius: 16,
        background: "rgba(225,90,90,0.10)", color: "#e15a5a",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <Icon as={Lock} size={28} strokeWidth={1.5}/>
      </div>
      <div style={{ fontSize: 18, fontWeight: 700, color: t.text || "#f0f0f0" }}>Accès refusé</div>
      <div style={{ fontSize: 13, maxWidth: 400, lineHeight: 1.5 }}>
        Vous n'avez pas accès à cette page{page ? ` (« ${page} »)` : ""}. Contactez un administrateur si vous pensez qu'il s'agit d'une erreur.
      </div>
    </div>
  );
}

// ─── FALLBACK DE CHARGEMENT (pages lazy-loaded) ──────────────────────────────
function PageLoader({ T }) {
  const t = T || {};
  return (
    <div style={{
      flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center",
      padding: 40, color: t.textMuted || "#888", background: t.bg || "#1e2128",
      fontFamily: "'Barlow Condensed','Arial Narrow',sans-serif", fontSize: 13, letterSpacing: 2,
    }}>
      CHARGEMENT…
    </div>
  );
}

import { Sidebar, BottomNav, LABELS_PAGES, idsPagesDuMenu, useOrganisationDuJour } from "./Renovation/Navigation";
import { pageAOuvrirAuDemarrage } from "./Renovation/organisationJour.js";
import BarreOnglets, { MAX_ONGLETS } from "./Renovation/BarreOnglets";
import PanneauProfil from "./Renovation/ProfilNotifications";
import { useBoiteNotifications, BoutonCloche, PanneauBoite } from "./Renovation/ClocheNotifications";
import { lienVersNavigation } from "./notificationsPushV1";
import PageDashboard          from "./Renovation/Dashboard";
import PagePlanning           from "./Renovation/Planning";
import PagePlanningMensuel    from "./Renovation/PlanningMensuel";
import OngletsPlanning        from "./Renovation/OngletsPlanning.jsx";
import PageNotesEtTodo        from "./Renovation/NotesEtTodo";
import PageCommandes          from "./Renovation/Commandes";
import PageCaptureCommandeMobile from "./Renovation/CaptureCommandeMobile";
import PageRapprochementFactures from "./Renovation/RapprochementFactures";
import PageEncoursFournisseurs from "./Renovation/PageEncoursFournisseurs";
import PageBlEnAttente from "./Renovation/PageBlEnAttente";
import PageBanque from "./Renovation/PageBanque";
import PageJustificatifsEntreprise from "./Renovation/PageJustificatifsEntreprise";
import PagePlanningCommandes  from "./Renovation/PagePlanningCommandes";
import BoutonAide             from "./Renovation/PageAide";
import BulleTodo              from "./Renovation/BulleTodo";
import PageEquipe             from "./Renovation/Equipe";
import PageBilanPeriode       from "./Renovation/BilanPeriode";
import PageAlertes            from "./Renovation/PageAlertes";
import PageRetoursTerrain     from "./Renovation/RetoursTerrain";
import PageQualiteComptesRendus from "./Renovation/PageQualiteComptesRendus";
import PageNotesOuvriers      from "./Renovation/PageNotesOuvriers";
import PageValidation         from "./Renovation/Validation";
import PagePlans              from "./Renovation/Plans";
import PageAdmin              from "./Renovation/Admin";
import PageRapportMobile      from "./Renovation/RapportMobile";
// Chargement paresseux qui survit à un chunk disparu.
//
// L'application est une PWA à service worker « prompt » (skipWaiting: false) :
// un téléphone peut rester longtemps sur un index.html précaché qui référence
// des chunks supprimés par les déploiements suivants. Si le précache a été
// partiellement évincé — ce que font les navigateurs mobiles sous pression de
// stockage — la requête part au réseau, reçoit un 404, et l'import échoue.
//
// Sans reprise, React reste bloqué sur le Suspense : écran blanc, sans message,
// et sur un téléphone on ne peut ni ouvrir la console ni forcer le vidage du
// cache. C'était exactement le symptôme « impossible d'ouvrir Invest ».
//
// On retente une fois, puis on recharge en cassant le cache. Le drapeau en
// sessionStorage empêche la boucle : si le rechargement ne suffit pas, on
// laisse l'erreur remonter à l'ErrorBoundary, qui offre une sortie manuelle.
function lazyAvecReprise(importer, cle) {
  return lazy(() =>
    importer().catch(async (err) => {
      console.warn(`[chunk] échec de chargement (${cle})`, err);
      try { return await importer(); } catch { /* deuxième essai perdu aussi */ }

      const drapeau = `chunk_reload_${cle}`;
      if (typeof sessionStorage !== "undefined" && !sessionStorage.getItem(drapeau)) {
        sessionStorage.setItem(drapeau, "1");
        // Purge des caches du service worker : c'est lui qui sert l'index
        // périmé, un simple reload retomberait dessus.
        try {
          if ("caches" in window) {
            const noms = await caches.keys();
            await Promise.all(noms.map(n => caches.delete(n)));
          }
          if (navigator.serviceWorker?.getRegistrations) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map(r => r.unregister()));
          }
        } catch { /* on recharge quand même */ }
        window.location.reload();
        // Promesse qui ne se résout jamais : le rechargement est en cours.
        return new Promise(() => {});
      }
      throw err;
    })
  );
}

import PageInfoClient         from "./Renovation/PageInfoClient";
import PageChantiers          from "./Renovation/PageChantiers";

// Pages lourdes ou peu fréquentes : chargées à la demande (code-splitting) pour
// alléger le bundle initial. recharts (Invest) et xlsx
// (PhasageV2 via devisImport) ne sont ainsi plus dans le chunk principal.
const PagePhasageV2          = lazy(() => import("./Renovation/PhasageV2"));
const PageOperations         = lazy(() => import("./Renovation/PageOperations"));
const PageBibliotheque       = lazy(() => import("./Renovation/Bibliotheque"));
const PageBibliothequeMateriaux = lazy(() => import("./Renovation/PageBibliothequeMateriaux"));
const PageSuggestionsMateriaux = lazy(() => import("./Renovation/PageSuggestionsMateriaux"));
const PageGuideOuvrages      = lazy(() => import("./Renovation/PageGuideOuvrages"));
const PageJournalMaj         = lazy(() => import("./Renovation/PageJournalMaj"));
// Pôle Énergie, tâche 1.1 : page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs).
const PageParcEquipements    = lazy(() => import("./Energie/PageParcEquipements"));
// Pôle Énergie, tâche 1.3a : page « Interventions » (même mécanisme).
const PageInterventions      = lazy(() => import("./Energie/PageInterventions"));
// Pôle Énergie, tâche 3.1 : page « Habilitations » (fiche compétences), même mécanisme.
const PageHabilitations      = lazy(() => import("./Energie/PageHabilitations"));
// Pôle Énergie, tâche 3.3 : coffre administratif (page propre à l'espace Énergie).
const PageCoffreAdministratif = lazy(() => import("./Energie/PageCoffreAdministratif"));
const PageStockFluides = lazy(() => import("./Energie/PageStockFluides"));
// Pôle Énergie, tâche 4.1 : contrats d'entretien (page propre à l'espace Énergie).
const PageContratsEntretien  = lazy(() => import("./Energie/PageContratsEntretien"));
const PageInventaireEquipes  = lazy(() => import("./Renovation/PageInventaireEquipes"));
const PageInvest             = lazyAvecReprise(() => import("./PageInvest"), "invest");
// Espace Profero Plan (division de bâtiments) : un espace du portail depuis le
// 10/12/2026 (décision de François), plus une page du menu Rénovation. Tout le
// code de src/Division/ est chargé à la demande, avec la coquille de l'espace.
const EspaceProferoPlan      = lazyAvecReprise(() => import("./Division/EspaceProferoPlan"), "plan");
const PageHeuresSalaries     = lazy(() => import("./Renovation/HeuresSalaries"));
const PageEtatsFinanciers    = lazy(() => import("./Renovation/EtatsFinanciers"));
const EspaceOuvrier          = lazy(() => import("./Renovation/EspaceOuvrier"));

// ─── PERMISSIONS PAR RÔLE ────────────────────────────────────────────────────
// Centralisé dans src/access.js. App.jsx charge la config au mount et propage.
import { loadAccessConfig, canAccess as _canAccess, ROLE_PAGES_DEFAULT_RENOVATION, PAGES_RENOVATION, estPageRenovation } from "./access";
import { estPageEnergie, peutOuvrirPageEnergie, rolePagesPourEspace, PAGE_PARC } from "./Energie/pagesEnergie.js";
import { PAGE_INTERVENTIONS } from "./Energie/pagesEnergie.js";
import { PAGE_HABILITATIONS } from "./Energie/pagesEnergie.js";
import { PAGE_COFFRE } from "./Energie/pagesEnergie.js";
import { PAGE_STOCK_FLUIDES } from "./Energie/pagesEnergie.js";
import { PAGE_CONTRATS } from "./Energie/pagesEnergie.js";
// Lot 5 (Refonte Opérations) : Opérations porte d'entrée, liste Chantiers hors menu.
import { estPageDuMenu, pageDestination } from "./Renovation/navigationOperations.js";

// ─── PAGE D'ARRIVÉE DU JOUR (organisation de la semaine, règle 5) ───────────
// Décidée une seule fois par ouverture de l'application (chargement de la
// page, ou connexion par le formulaire) : revenir du portail vers Rénovation
// ne la réapplique pas. Voir MainApp.
let pageDArriveeDecidee = false;
const reinitialiserPageDArrivee = () => { pageDArriveeDecidee = false; };

// ─── GESTIONNAIRE D'ERREUR GLOBAL ────────────────────────────────────────────
if (typeof window !== "undefined") {
  window.onerror = function(msg, src, line, col, err) {
    document.body.innerHTML = `<div style="background:#1a0000;color:#ff8888;padding:30px;font-family:monospace;min-height:100vh">
      <h2 style="color:#ff4444">🔴 Erreur JS</h2>
      <p><b>Message:</b> ${msg}</p><p><b>Fichier:</b> ${src}</p>
      <p><b>Ligne:</b> ${line}:${col}</p>
      <pre style="margin-top:16px;font-size:12px;opacity:.8">${err?.stack||""}</pre>
    </div>`;
    return false;
  };
  window.onunhandledrejection = function(ev) {
    document.body.innerHTML = `<div style="background:#1a0000;color:#ff8888;padding:30px;font-family:monospace;min-height:100vh">
      <h2 style="color:#ff4444">🔴 Promise rejetée</h2>
      <pre>${ev.reason?.stack || ev.reason}</pre>
    </div>`;
  };
}

// ─── ERROR BOUNDARY ───────────────────────────────────────────────────────────
// Vide tout ce que le navigateur garde de l'application et recharge.
//
// Sur téléphone c'est la seule sortie possible : pas de console, et un simple
// rafraîchissement retombe sur l'index.html servi par le service worker.
async function reinitialiserEtRecharger() {
  try {
    if ("caches" in window) {
      const noms = await caches.keys();
      await Promise.all(noms.map(n => caches.delete(n)));
    }
    if (navigator.serviceWorker?.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch (e) { console.warn("Purge du cache incomplète", e); }
  window.location.reload();
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null, detail: false }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("[ErrorBoundary]", error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    const e = this.state.error;
    return (
      <div style={{background:"#12151b",color:"#e8ecf3",minHeight:"100vh",padding:"28px 20px",
        fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif",display:"flex",
        flexDirection:"column",alignItems:"center",justifyContent:"center",gap:18,textAlign:"center"}}>
        <div style={{fontSize:44,lineHeight:1}}>⚠</div>
        <div style={{fontSize:24,fontWeight:800,maxWidth:420,lineHeight:1.2}}>
          {this.props.titre || "L'application n'a pas pu s'ouvrir"}
        </div>
        <div style={{fontSize:15,color:"#a3adbf",maxWidth:400,lineHeight:1.5}}>
          Le plus souvent c'est une version en cache qui n'est plus à jour.
          Le bouton ci-dessous la remplace par la dernière.
        </div>
        {/* Cible tactile large : ce bouton est parfois la seule issue. */}
        <button onClick={reinitialiserEtRecharger}
          style={{background:"#d6a84c",color:"#071426",border:"none",borderRadius:10,
            padding:"15px 28px",fontSize:16,fontWeight:800,cursor:"pointer",
            fontFamily:"inherit",minWidth:220,marginTop:4}}>
          Vider le cache et recharger
        </button>
        <button onClick={() => this.setState(s => ({ detail: !s.detail }))}
          style={{background:"transparent",color:"#6f7889",border:"none",fontSize:13,
            cursor:"pointer",fontFamily:"inherit",textDecoration:"underline"}}>
          {this.state.detail ? "Masquer le détail technique" : "Détail technique"}
        </button>
        {this.state.detail && (
          <pre style={{whiteSpace:"pre-wrap",wordBreak:"break-word",fontSize:11,lineHeight:1.5,
            color:"#ea8079",background:"#191d25",border:"1px solid #2a3038",borderRadius:8,
            padding:12,maxWidth:"100%",overflowX:"auto",textAlign:"left"}}>
            {e?.message}{"\n\n"}{e?.stack}
          </pre>
        )}
      </div>
    );
  }
}

// ─── CSS COMMUN ───────────────────────────────────────────────────────────────
// Fond des écrans de connexion et du portail : Angers de nuit (photo retouchée,
// SANS logo ni slogan incrustés : l'écran affiche lui-même le logo du Groupe,
// jamais deux fois). Voile sombre en haut et en bas pour la lisibilité des logos
// et des textes ; le dégradé bleu nuit de www.groupe-profero.com reste dessous,
// visible tant que la photo n'est pas chargée (elle n'est pas mise en cache hors ligne).
const FOND_PHOTO = "/fonds/profero-angers-nuit-v2.webp";
const FOND_MARQUE = [
  "linear-gradient(180deg, rgba(3,7,18,0.72) 0%, rgba(3,7,18,0.38) 38%, rgba(3,7,18,0.45) 62%, rgba(3,7,18,0.85) 100%)",
  `url(${FOND_PHOTO}) 62% center / cover no-repeat`,
  "linear-gradient(145deg, #030712 0%, #071426 58%, #0c1f3a 100%)",
].join(", ");
// Ombre portée des logos posés sur la photo. Le portail ne montre le logo du
// Groupe qu'une fois (au centre) ; le logo Invest, bleu marine, est éclairci
// (brightness) pour rester lisible sur les cartes bleu nuit.
const OMBRE_LOGO = "drop-shadow(0 2px 12px rgba(0,0,0,0.65))";

// Slogan du Groupe, sous la connexion et en pied du portail (texte, pas image :
// il passe à la ligne proprement sur téléphone).
const SLOGAN_GROUPE = ["Investissement immobilier", "Rénovation", "Accompagnement"];
function SloganGroupe({ style }) {
  return (
    <div style={{ display:"flex", flexWrap:"wrap", justifyContent:"center", alignItems:"center", columnGap:14, rowGap:6,
      fontSize:13, letterSpacing:3, textTransform:"uppercase", color:"rgba(236,224,196,0.9)",
      textShadow:"0 1px 8px rgba(0,0,0,0.85)", textAlign:"center", ...style }}>
      {SLOGAN_GROUPE.map((m, i) => (
        <React.Fragment key={m}>
          {i > 0 && <span aria-hidden="true" style={{ width:5, height:5, borderRadius:"50%", background:"#d6a84c", display:"inline-block" }}/>}
          <span>{m}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

const CSS_BASE = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@400;600;700;800&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Barlow Condensed','Arial Narrow',sans-serif; }
  .login-input {
    width: 100%; background: #071426; border: 1.5px solid rgba(214,168,76,0.22);
    border-radius: 10px; padding: 14px 16px; font-size: 16px;
    font-family: inherit; color: #fff; outline: none; transition: border-color .15s;
  }
  .login-input:focus { border-color: #d6a84c; }
  .login-btn {
    width: 100%; padding: 15px; border: none; border-radius: 10px;
    background: linear-gradient(135deg, #fff0c8, #d6a84c); color: #071426; font-family: inherit;
    font-size: 16px; font-weight: 800; cursor: pointer; letter-spacing: .5px;
    transition: opacity .15s;
  }
  .login-btn:disabled { opacity: .5; cursor: not-allowed; }
  .login-btn:hover:not(:disabled) { opacity: .9; }
  .portal-card {
    background: rgba(12,31,58,0.84); border: 1px solid rgba(214,168,76,0.22); border-radius: 20px;
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
    padding: 36px 32px; cursor: pointer; transition: all .2s; position: relative; overflow: hidden;
    display: flex; flex-direction: column; gap: 16px;
  }
  .portal-card:hover:not(.disabled) {
    border-color: rgba(214,168,76,0.6);
    transform: translateY(-4px);
    box-shadow: 0 20px 50px rgba(0,0,0,0.4), 0 0 0 1px rgba(214,168,76,0.25);
  }
  .portal-card.disabled { cursor: not-allowed; opacity: .55; }
  .portal-card-invest:hover:not(.disabled) {
    border-color: rgba(214,168,76,0.6) !important;
    box-shadow: 0 20px 50px rgba(0,0,0,0.4), 0 0 0 1px rgba(214,168,76,0.25) !important;
  }
  .portal-card-plan:hover:not(.disabled) {
    border-color: rgba(253,186,116,0.6) !important;
    box-shadow: 0 20px 50px rgba(0,0,0,0.4), 0 0 0 1px rgba(253,186,116,0.25) !important;
  }
  .portal-card-energie:hover:not(.disabled) {
    border-color: rgba(234,108,20,0.6) !important;
    box-shadow: 0 20px 50px rgba(0,0,0,0.4), 0 0 0 1px rgba(234,108,20,0.25) !important;
  }
  @media (max-width: 640px) {
    .portal-card { padding: 26px 22px; }
  }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.4} }
`;

// ─── PAGE CRÉATION MOT DE PASSE (invitation / réinitialisation) ──────────────
// N'est affichée que pour la session délivrée par le lien (voir src/authLien.mjs :
// le type de lien dans l'URL ne suffit jamais). `user` est l'utilisateur de
// cette session ; il est revérifié avant l'enregistrement.
function PageCreerMotDePasse({ mode = "invite", user, onDone, onAnnuler }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm]   = useState("");
  const [loading, setLoading]   = useState(false);
  const [erreur, setErreur]     = useState("");
  const [succes, setSucces]     = useState(false);
  const reinit = mode === "recovery";

  // Pas de rechargement automatique (mise à jour PWA) pendant la saisie : le
  // lien est déjà consommé, un rechargement ferait perdre l'écran.
  useEffect(() => {
    markDirty("mot-de-passe");
    return () => markClean("mot-de-passe");
  }, []);

  const handleSubmit = async () => {
    if (password.length < 8) { setErreur("Le mot de passe doit contenir au moins 8 caractères."); return; }
    if (password !== confirm) { setErreur("Les mots de passe ne correspondent pas."); return; }
    setLoading(true); setErreur("");
    // La session active doit toujours être celle du lien : si elle a expiré ou
    // changé entre-temps (autre onglet), on n'écrit rien.
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || !user || session.user?.id !== user.id) {
      setErreur("Votre session a expiré ou a changé. Rouvrez le lien reçu par email, ou demandez-en un nouveau.");
      setLoading(false); return;
    }
    // Supabase reste l'autorité : updateUser exige une session valide.
    const { error } = await supabase.auth.updateUser({ password });
    if (error) { setErreur("Erreur : " + error.message); setLoading(false); return; }
    consommerLienAuth();
    setSucces(true);
    setTimeout(() => onDone(), 1500);
  };

  return (
    <div style={{ minHeight:"100vh", background:FOND_MARQUE, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif", padding:"20px" }}>
      <style>{CSS_BASE}</style>
      <div style={{ width:"100%", maxWidth:420 }}>
        <div style={{ textAlign:"center", marginBottom:40 }}>
          <img src={LOGO_GROUPE_H} alt="Groupe Profero" style={{ height:64, objectFit:"contain", filter:OMBRE_LOGO }}/>
          <div style={{ marginTop:12, fontSize:13, letterSpacing:3, textTransform:"uppercase", color:"rgba(214,168,76,0.9)", textShadow:"0 1px 8px rgba(0,0,0,0.7)" }}>
            {reinit ? "Espace collaborateurs" : "Bienvenue chez Profero"}
          </div>
        </div>
        <div style={{ background:"rgba(12,31,58,0.88)", backdropFilter:"blur(8px)", WebkitBackdropFilter:"blur(8px)", border:"1px solid rgba(214,168,76,0.22)", borderRadius:16, padding:"32px 28px", boxShadow:"0 20px 60px rgba(0,0,0,0.5)" }}>
          <div style={{ fontSize:22, fontWeight:800, color:"#fff", marginBottom:6 }}>
            {reinit ? "Définir un nouveau mot de passe" : "Créer votre mot de passe"}
          </div>
          <div style={{ fontSize:14, color:"rgba(255,255,255,0.35)", marginBottom:14, lineHeight:1.6 }}>
            {reinit
              ? "Choisissez un nouveau mot de passe. L'ancien ne fonctionnera plus."
              : "Bienvenue ! Définissez votre mot de passe pour accéder à votre espace collaborateur."}
          </div>
          {/* Identité de la session réellement active : si le lien a été ouvert
              dans un navigateur déjà connecté, c'est ce compte-ci qui est actif. */}
          <div style={{ fontSize:13, color:"rgba(255,255,255,0.55)", marginBottom:24 }}>
            Compte : <strong style={{ color:"#fff" }}>{user?.email || "—"}</strong>
          </div>
          {succes ? (
            <div style={{ background:"rgba(80,200,120,0.12)", border:"1px solid rgba(80,200,120,0.3)", borderRadius:8, padding:"14px", fontSize:15, color:"#50c878", textAlign:"center" }}>
              ✓ Mot de passe enregistré ! Redirection…
            </div>
          ) : (
            <>
              <div style={{ marginBottom:16 }}>
                <label style={{ fontSize:11, fontWeight:700, letterSpacing:2, textTransform:"uppercase", color:"rgba(255,255,255,0.4)", display:"block", marginBottom:8 }}>Nouveau mot de passe</label>
                <input className="login-input" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimum 8 caractères" onKeyDown={e=>e.key==="Enter"&&handleSubmit()}/>
              </div>
              <div style={{ marginBottom:24 }}>
                <label style={{ fontSize:11, fontWeight:700, letterSpacing:2, textTransform:"uppercase", color:"rgba(255,255,255,0.4)", display:"block", marginBottom:8 }}>Confirmer le mot de passe</label>
                <input className="login-input" type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Répétez le mot de passe" onKeyDown={e=>e.key==="Enter"&&handleSubmit()}/>
              </div>
              {erreur && (
                <div style={{ background:"rgba(224,92,92,0.12)", border:"1px solid rgba(224,92,92,0.3)", borderRadius:8, padding:"10px 14px", fontSize:14, color:"#e05c5c", marginBottom:20 }}>
                  {erreur}
                </div>
              )}
              <button className="login-btn" onClick={handleSubmit} disabled={loading}>
                {loading ? "Enregistrement…" : "Définir mon mot de passe →"}
              </button>
              {onAnnuler && (
                <button onClick={onAnnuler} disabled={loading}
                  style={{ marginTop:14, width:"100%", background:"none", border:"none", color:"rgba(255,255,255,0.4)", fontSize:13, cursor:"pointer", fontFamily:"inherit", textDecoration:"underline" }}>
                  Ce n'est pas votre compte ? Se déconnecter
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── PAGE DE CONNEXION ────────────────────────────────────────────────────────
function PageLogin({ onLogin }) {
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading]   = useState(false);
  const [erreur, setErreur]     = useState("");

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) { setErreur("Veuillez remplir tous les champs."); return; }
    setLoading(true); setErreur("");
    try {
      // Saisie sans « @ » = identifiant d'un compte sans email → converti en
      // email synthétique identifiant@profero.local (voir constants.js).
      const saisie = email.trim().toLowerCase();
      const loginEmail = saisie.includes("@") ? saisie : loginEmailFromIdentifiant(saisie);
      const { data, error } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
      if (error) {
        // Refus du hook d'accès (supabase/migrations/20260930170000_…) : il ne
        // survient qu'APRÈS un mot de passe correct, le dire ne révèle rien.
        setErreur(/Accès Profero refusé/.test(error.message || "")
          ? "Votre compte a été désactivé ou n'est pas autorisé. Contactez l'administrateur."
          : "Email/identifiant ou mot de passe incorrect.");
        setLoading(false); return;
      }
      // Compte externe (jeton « client_invest ») : sous-traitant → son espace,
      // client Invest → /espace-client. Jamais la liste des collaborateurs.
      const externe = await destinationExterne(data.session);
      if (externe === DESTINATION_INDETERMINEE) {
        setErreur("Impossible de vérifier votre accès pour le moment. Vérifiez votre connexion et réessayez.");
        await supabase.auth.signOut(); setLoading(false); return;
      }
      if (externe) { window.location.replace(externe); return; }
      const { data: profil, error: profilErr } = await supabase
        .from("utilisateurs").select("*").eq("email", data.user.email).single();
      if (profilErr || !profil) {
        setErreur("Compte non trouvé. Contactez l'administrateur.");
        await supabase.auth.signOut(); setLoading(false); return;
      }
      if (!profil.actif) {
        setErreur("Votre compte a été désactivé. Contactez l'administrateur.");
        await supabase.auth.signOut(); setLoading(false); return;
      }
      onLogin(data.user, { ...profil, branches: normalizeBranches(profil.branches) });
    } catch { setErreur("Une erreur est survenue. Réessayez."); }
    setLoading(false);
  };

  return (
    <div style={{ minHeight:"100vh", background:FOND_MARQUE, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif", padding:"20px" }}>
      <style>{CSS_BASE}</style>
      <div style={{ width:"100%", maxWidth:420 }}>
        <div style={{ textAlign:"center", marginBottom:40 }}>
          <img src={LOGO_GROUPE_H} alt="Groupe Profero" style={{ height:64, objectFit:"contain", filter:OMBRE_LOGO }}/>
          <div style={{ marginTop:12, fontSize:13, letterSpacing:3, textTransform:"uppercase", color:"rgba(214,168,76,0.9)", textShadow:"0 1px 8px rgba(0,0,0,0.7)" }}>
            Espace collaborateurs
          </div>
        </div>
        <div style={{ background:"rgba(12,31,58,0.88)", backdropFilter:"blur(8px)", WebkitBackdropFilter:"blur(8px)", border:"1px solid rgba(214,168,76,0.22)", borderRadius:16, padding:"32px 28px", boxShadow:"0 20px 60px rgba(0,0,0,0.5)" }}>
          <div style={{ fontSize:22, fontWeight:800, color:"#fff", marginBottom:6 }}>Connexion</div>
          <div style={{ fontSize:14, color:"rgba(255,255,255,0.35)", marginBottom:28 }}>Accès réservé aux collaborateurs Profero</div>
          <div style={{ marginBottom:16 }}>
            <label style={{ fontSize:11, fontWeight:700, letterSpacing:2, textTransform:"uppercase", color:"rgba(255,255,255,0.4)", display:"block", marginBottom:8 }}>Email ou identifiant</label>
            <input className="login-input" type="text" autoCapitalize="none" autoCorrect="off" value={email} onChange={e=>setEmail(e.target.value)} placeholder="votre@email.com ou identifiant" onKeyDown={e=>e.key==="Enter"&&handleLogin()}/>
          </div>
          <div style={{ marginBottom:24 }}>
            <label style={{ fontSize:11, fontWeight:700, letterSpacing:2, textTransform:"uppercase", color:"rgba(255,255,255,0.4)", display:"block", marginBottom:8 }}>Mot de passe</label>
            <input className="login-input" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" onKeyDown={e=>e.key==="Enter"&&handleLogin()}/>
          </div>
          {erreur && (
            <div style={{ background:"rgba(224,92,92,0.12)", border:"1px solid rgba(224,92,92,0.3)", borderRadius:8, padding:"10px 14px", fontSize:14, color:"#e05c5c", marginBottom:20 }}>
              {erreur}
            </div>
          )}
          <button className="login-btn" onClick={handleLogin} disabled={loading}>
            {loading ? "Connexion…" : "Se connecter →"}
          </button>
        </div>
        <div style={{ textAlign:"center", marginTop:20, fontSize:12, color:"rgba(255,255,255,0.6)", textShadow:"0 1px 6px rgba(0,0,0,0.8)" }}>
          Problème de connexion ? Contactez l'administrateur.
        </div>
        <SloganGroupe style={{ marginTop:40 }}/>
      </div>
    </div>
  );
}

// ─── PORTAIL GROUPE ───────────────────────────────────────────────────────────
function PagePortail({ user, profil, onSelectBranche, onLogout }) {
  // Branches de la base + « plan » et « energie » ajoutées d'après le rôle (src/constants.js).
  const branches    = branchesEffectives(profil);
  const hasReno     = branches.includes("renovation");
  const hasInvest   = branches.includes("invest");
  const hasPlan     = branches.includes(BRANCHE_PLAN);
  const hasEnergie  = branches.includes(BRANCHE_ENERGIE);
  const ROLE_LABELS = { admin:"Administrateur", conducteur:"Conducteur de travaux", commercial:"Commercial", comptable:"Comptable", charge_affaires:"Chargé d'affaires" };

  return (
    <div style={{ minHeight:"100vh", background:FOND_MARQUE, display:"flex", flexDirection:"column", fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif" }}>
      <style>{CSS_BASE}</style>
      <div style={{ padding:"20px clamp(14px,4vw,32px)", display:"flex", flexWrap:"wrap", gap:12, alignItems:"center", justifyContent:"flex-end", borderBottom:"1px solid rgba(255,255,255,0.08)", background:"rgba(3,7,18,0.45)", backdropFilter:"blur(6px)", WebkitBackdropFilter:"blur(6px)" }}>
        <div style={{ display:"flex", alignItems:"center", gap:16 }}>
          <div style={{ textAlign:"right" }}>
            <div style={{ fontSize:14, fontWeight:700, color:"#fff" }}>{profil?.nom || user?.email}</div>
            <div style={{ fontSize:10, letterSpacing:1.5, textTransform:"uppercase", color:"rgba(214,168,76,0.8)" }}>
              {ROLE_LABELS[profil?.role] || profil?.role}
            </div>
          </div>
          <button onClick={onLogout} style={{ display:"inline-flex",alignItems:"center",gap:6, background:"rgba(224,92,92,0.1)", border:"1px solid rgba(224,92,92,0.25)", borderRadius:8, padding:"8px 14px", color:"#e05c5c", fontSize:13, cursor:"pointer", fontFamily:"inherit", fontWeight:600 }}>
            <Icon as={LogOut} size={14}/>
            Déconnexion
          </button>
        </div>
      </div>
      <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"40px 20px" }}>
        <div style={{ textAlign:"center", marginBottom:56 }}>
          <img src={LOGO_GROUPE_H} alt="Groupe Profero" style={{ height:72, objectFit:"contain", marginBottom:18, filter:OMBRE_LOGO }}/>
          <div style={{ fontSize:32, fontWeight:800, color:"#fff", letterSpacing:.5, textShadow:"0 2px 14px rgba(0,0,0,0.7)" }}>Choisissez votre espace</div>
          <div style={{ fontSize:15, color:"rgba(255,255,255,0.75)", marginTop:8, textShadow:"0 1px 8px rgba(0,0,0,0.8)" }}>
            Bonjour {profil?.nom?.split(" ")[0] || "vous"} — sélectionnez l'espace auquel accéder
          </div>
        </div>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(min(400px,100%),1fr))", gap:24, width:"100%", maxWidth:920 }}>
          <div className={`portal-card${!hasReno?" disabled":""}`} onClick={()=>hasReno&&onSelectBranche("renovation")}>
            <div style={{ position:"absolute", top:0, left:0, right:0, height:3, background:"linear-gradient(90deg,#FFC200,#ff9500)", borderRadius:"20px 20px 0 0" }}/>
            <div style={{ display:"flex", alignItems:"center", minHeight:56 }}>
              <img src={LOGO_RENO_H} alt="Profero Rénovation" style={{ height:56, objectFit:"contain", objectPosition:"left" }}/>
            </div>
            <div style={{ fontSize:14, color:"rgba(255,255,255,0.4)", lineHeight:1.6 }}>
              Planning chantiers, commandes, équipes, phasage, comptes rendus et suivi de travaux.
            </div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
              {["Planning","Commandes","Équipe","Phasage","Comptes rendus"].map(tag=>(
                <span key={tag} style={{ fontSize:11, padding:"3px 10px", borderRadius:20, background:"rgba(255,194,0,0.08)", border:"1px solid rgba(255,194,0,0.15)", color:"rgba(255,194,0,0.7)", letterSpacing:.5 }}>{tag}</span>
              ))}
            </div>
            {hasReno
              ? <div style={{ display:"flex", alignItems:"center", gap:8, color:"#FFC200", fontWeight:700, fontSize:14 }}>Accéder <span style={{fontSize:18}}>→</span></div>
              : <div style={{ fontSize:12, color:"rgba(255,255,255,0.25)" }}>Accès non autorisé</div>
            }
          </div>
          <div className={`portal-card portal-card-invest${!hasInvest?" disabled":""}`} onClick={()=>hasInvest&&onSelectBranche("invest")}>
            <div style={{ position:"absolute", top:0, left:0, right:0, height:3, background:"linear-gradient(90deg,#fff0c8,#d6a84c)", borderRadius:"20px 20px 0 0" }}/>
            <div style={{ display:"flex", alignItems:"center", minHeight:56 }}>
              <img src={LOGO_INVEST_H} alt="Profero Invest" style={{ height:56, objectFit:"contain", objectPosition:"left", filter:"brightness(2)" }}/>
            </div>
            <div style={{ fontSize:14, color:"rgba(255,255,255,0.4)", lineHeight:1.6 }}>
              Prospection et suivi des clients investisseurs, sourcing et analyse des biens, simulation de rentabilité, structuration et suivi financier des projets.
            </div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
              {["Prospection","CRM Clients","Sourcing","Biens","Simulateur","Suivi financier"].map(tag=>(
                <span key={tag} style={{ fontSize:11, padding:"3px 10px", borderRadius:20, background:"rgba(214,168,76,0.08)", border:"1px solid rgba(214,168,76,0.2)", color:"rgba(214,168,76,0.85)", letterSpacing:.5 }}>{tag}</span>
              ))}
            </div>
            {hasInvest
              ? <div style={{ display:"flex", alignItems:"center", gap:8, color:"#d6a84c", fontWeight:700, fontSize:14 }}>Accéder <span style={{fontSize:18}}>→</span></div>
              : <div style={{ fontSize:12, color:"rgba(255,255,255,0.25)" }}>Accès non autorisé</div>
            }
          </div>
          <div data-portail-carte="plan" className={`portal-card portal-card-plan${!hasPlan?" disabled":""}`} onClick={()=>hasPlan&&onSelectBranche(BRANCHE_PLAN)}>
            <div style={{ position:"absolute", top:0, left:0, right:0, height:3, background:"linear-gradient(90deg,#C4C9D0,#5F6670)", borderRadius:"20px 20px 0 0" }}/>
            <div style={{ display:"flex", alignItems:"center", minHeight:56 }}>
              <img src={LOGO_PLAN_H} alt="Profero Plan" style={{ height:56, maxWidth:"100%", objectFit:"contain", objectPosition:"left" }}/>
            </div>
            <div style={{ fontSize:14, color:"rgba(255,255,255,0.4)", lineHeight:1.6 }}>
              Études de division de bâtiments en logements : relevé, contraintes, découpes et usages des pièces.
            </div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
              {["Relevé iMapper","Contraintes","Découpes","Usages","Exports"].map(tag=>(
                <span key={tag} style={{ fontSize:11, padding:"3px 10px", borderRadius:20, background:"rgba(253,186,116,0.08)", border:"1px solid rgba(253,186,116,0.18)", color:"rgba(253,186,116,0.85)", letterSpacing:.5 }}>{tag}</span>
              ))}
            </div>
            {hasPlan
              ? <div style={{ display:"flex", alignItems:"center", gap:8, color:"#C4C9D0", fontWeight:700, fontSize:14 }}>Accéder <span style={{fontSize:18}}>→</span></div>
              : <div style={{ fontSize:12, color:"rgba(255,255,255,0.25)" }}>Accès non autorisé</div>
            }
          </div>
          {/* Profero Énergie : ouvert à l'admin et au conducteur (décisions de François
              du 16/12/2026 et du 17/12/2026, aAccesProferoEnergie). Pour les autres rôles, la carte reste « Bientôt
              disponible » et ne s'ouvre pas. */}
          <div data-portail-carte="energie" className={`portal-card portal-card-energie${!hasEnergie?" disabled":""}`} title={hasEnergie?"Ouvrir l'espace Profero Énergie":"Espace Profero Énergie bientôt disponible"} onClick={()=>hasEnergie&&onSelectBranche(BRANCHE_ENERGIE)}>
            <div style={{ position:"absolute", top:0, left:0, right:0, height:3, background:"linear-gradient(90deg,#FDBA74,#EA6C14)", borderRadius:"20px 20px 0 0" }}/>
            <div style={{ display:"flex", alignItems:"center", minHeight:56 }}>
              <img src={LOGO_ENERGIE_H} alt="Profero Énergie" style={{ height:56, maxWidth:"100%", objectFit:"contain", objectPosition:"left" }}/>
            </div>
            <div style={{ fontSize:14, color:"rgba(255,255,255,0.4)", lineHeight:1.6 }}>
              La nouvelle branche énergie du groupe Profero.
            </div>
            {hasEnergie
              ? <div style={{ display:"flex", alignItems:"center", gap:8, color:"#EA6C14", fontWeight:700, fontSize:14 }}>Accéder <span style={{fontSize:18}}>→</span></div>
              : <div style={{ display:"inline-flex", alignItems:"center", gap:6, background:"rgba(234,108,20,0.10)", border:"1px solid rgba(234,108,20,0.35)", borderRadius:8, padding:"8px 14px", alignSelf:"flex-start" }}>
                  <span style={{ width:7, height:7, borderRadius:"50%", background:"#EA6C14", display:"inline-block" }}/>
                  <span style={{ fontSize:12, color:"#FDBA74", fontWeight:700, letterSpacing:1, textTransform:"uppercase" }}>Bientôt disponible</span>
                </div>
            }
          </div>
        </div>
        <SloganGroupe style={{ marginTop:48 }}/>
        <div style={{ marginTop:14, fontSize:12, color:"rgba(255,255,255,0.45)", letterSpacing:1, textShadow:"0 1px 6px rgba(0,0,0,0.8)" }}>GROUPE PROFERO · ESPACE INTERNE</div>
      </div>
    </div>
  );
}

// ─── MAIN APP (Rénovation, et coquille de Profero Énergie) ────────────────────
// `espace` : « energie » pour l'espace Profero Énergie (projet
// profero-energie). Il change l'habillage (logo, couleur, tâche 2) et la LISTE
// DES CHANTIERS transmise aux pages (tâche 3) : chantiers clim seulement dans
// Énergie, chantiers non clim dans Rénovation (src/energieChantiers.mjs). Les
// pages reçoivent toujours branch="renovation" (droits des pages, agenda de
// l'équipe, bulle « Mes tâches »).
const LOGOS_ESPACE = { renovation: { h: LOGO_RENO_H, alt: "Profero Rénovation", texte: "Profero · Rénovation" }, energie: { h: LOGO_ENERGIE_H, alt: "Profero Énergie", texte: "Profero · Énergie" } };
function MainApp({ user, profil, onLogout, onRetourPortail, espace = "renovation" }) {
  const{year:iY,week:iW}=getCurrentWeek();
  const[year,setYear]=useState(iY);
  const[week,setWeek]=useState(iW);
  // Onglets façon navigateur : chaque onglet porte sa page. `page` / `setPage`
  // désignent la page de l'onglet actif, donc toute la navigation existante
  // (menu, liens entre pages) agit sur l'onglet courant.
  const[onglets,setOnglets]=useState([{id:1,page:"dashboard"}]);
  // « Mon profil » (notifications sur ce téléphone) : panneau, pas une page.
  const[profilOuvert,setProfilOuvert]=useState(false);
  // Cloche des notifications (projet notifications-push, tâche 3) : panneau, pas une page.
  const[boiteOuverte,setBoiteOuverte]=useState(false);
  const[ongletActif,setOngletActif]=useState(1);
  const prochainOnglet=React.useRef(2);
  const page=(onglets.find(o=>o.id===ongletActif)||onglets[0]).page;
  const setPage=useCallback((p)=>setOnglets(os=>os.map(o=>o.id===ongletActif?{...o,page:p}:o)),[ongletActif]);
  const ouvrirOnglet=(p)=>{
    if(onglets.length>=MAX_ONGLETS) return;
    const id=prochainOnglet.current++;
    setOnglets(os=>[...os,{id,page:p||page}]);
    setOngletActif(id);
  };
  const fermerOnglet=(id)=>{
    if(onglets.length<2) return;
    const i=onglets.findIndex(o=>o.id===id);
    const reste=onglets.filter(o=>o.id!==id);
    setOnglets(reste);
    if(id===ongletActif) setOngletActif(reste[Math.min(i,reste.length-1)].id);
  };
  const[theme,setTheme]=useState(()=>localStorage.getItem("theme")||"dark");
  const[view,setView]=useState("planifie");
  const[ouvriers,setOuvriers]=useState(DEFAULT_OUVRIERS);
  const[ouvrierEmails,setOuvrierEmails]=useState({});
  const[tauxHoraires,setTauxHoraires]=useState({});
  // Taux horaire MO prévisionnel global (€/h) — sert à estimer le coût MO prévu
  // dans le phasage v2 et la page Chantiers. 0 = non réglé (repli sur défaut).
  const[tauxMOPrev,setTauxMOPrev]=useState(0);
  // Barème daté des frais généraux (planning_config.fg_taux_horaires) — null = défaut du module.
  const[tauxFG,setTauxFG]=useState(null);
  // Vide tant que la table n'a pas répondu (plus de chantiers « par défaut »
  // fictifs : une écriture faite trop tôt ne doit jamais les créer en base).
  const[chantiers,setChantiers]=useState([]);
  // La liste des chantiers a été lue au moins une fois (bandeau de l'espace :
  // « aucun chantier clim » ne s'affiche jamais avant la lecture).
  const[chantiersLus,setChantiersLus]=useState(false);
  const[cells,setCells]=useState({});
  const[commandes,setCommandes]=useState({});
  const[notesData,setNotesData]=useState({});
  const[vehicules,setVehicules]=useState([]);
  const[syncing,setSyncing]=useState(false);
  const[connected,setConnected]=useState(false);
  const[lastSync,setLastSync]=useState(null);

  const T=THEMES[theme];
  // Chantiers montrés par les pages d'exploitation (planning, bilans, tableau
  // de bord, commandes, équipe, validation…) : règle unique estChantierActif()
  // (src/Renovation/chantierActif.mjs). Au lot 1 elle ne retire que les
  // chantiers archivés ; au lot 2 elle retirera « À l'étude » et « Perdu ».
  // Les pages qui masquaient déjà les terminés appellent estChantierActif()
  // elles-mêmes. Gestion (Chantiers, Opérations, Administration) et Chiffrage
  // (on chiffre un chantier avant qu'il soit actif — lot 2) : liste complète.
  // Espace ouvert (projet profero-energie, tâche 3) : `chantiers` garde la
  // liste COMPLÈTE lue en base ; les pages ne reçoivent que `chantiersEspace`
  // (chantiers clim dans Énergie, les autres dans Rénovation). Aucun montant
  // n'est recalculé : mêmes objets, mêmes pages, mêmes modules.
  const chantiersEspace=useMemo(()=>chantiersDeLEspace(chantiers,espace),[chantiers,espace]);
  // Chantiers de l'autre espace, à retirer des listes que certaines pages
  // lisent elles-mêmes (relevés des alertes, comptes rendus du bilan).
  const chantiersHorsEspace=useMemo(()=>idsChantiersHorsEspace(chantiers,espace),[chantiers,espace]);
  const chantiersExploitation=useMemo(()=>filtrerChantiersActifs(chantiersEspace,{inclureTermines:true}),[chantiersEspace]);
  // Une page modifie la liste de son espace : les chantiers de l'autre espace
  // sont remis à leur place (ni perdus en mémoire, ni réordonnés en base).
  const chantiersRef=React.useRef(chantiers);
  chantiersRef.current=chantiers;
  const setChantiersEspace=useCallback((suivant)=>setChantiers(prev=>{
    const liste=typeof suivant==="function"?suivant(chantiersDeLEspace(prev,espace)):suivant;
    return reintegrerChantiersMasques(prev,liste,espace);
  }),[espace]);
  const weekId=getWeekId(year,week);
  const role=profil?.role||"commercial";
  // Plusieurs espaces (branches de la base + Profero Plan d'après le rôle) → bouton « Portail ».
  const peutChangerBranche=branchesEffectives(profil).length>1;
  const branch="renovation";
  const espaceEnergie=espace===BRANCHE_ENERGIE;
  const accEspace=getBranchAccent(espaceEnergie?BRANCHE_ENERGIE:"renovation");
  const logoEspace=LOGOS_ESPACE[espaceEnergie?BRANCHE_ENERGIE:"renovation"];

  // ID du chantier à pré-sélectionner dans PageChantiers. SEUL chemin pour
  // ouvrir une fiche chantier (Opérations, Alertes, Notes des ouvriers) :
  // depuis le lot 5, la liste Chantiers n'est plus dans le menu, la fiche
  // garde l'identifiant de page « chantiers ». Reset après navigation.
  // Onglet de la fiche à ouvrir avec (projet refonte, tâche 7) : « facturation »,
  // « photo »… ; absent ou inconnu → Tableau de bord (ongletFicheValide).
  const [chantierToOpen, setChantierToOpen] = useState(null);
  const [ongletFicheToOpen, setOngletFicheToOpen] = useState(null);
  const ouvrirFicheChantier = (chantierId, onglet = null) => {
    setChantierToOpen(chantierId);
    setOngletFicheToOpen(typeof onglet === "string" ? onglet : null);
    setPage("chantiers");
  };
  // Phasage d'un logement, ouvert depuis la page Opérations (la page Phasage
  // n'est plus dans le menu depuis le 12/12/2026). La page relit le dernier
  // chantier ouvert dans « phasage_v2_chantier » à son ouverture.
  const ouvrirPhasageChantier = (chantierId) => {
    try { localStorage.setItem("phasage_v2_chantier", chantierId); } catch {}
    setPage("phasage-v2");
  };
  // Fil d'Ariane de la fiche chantier (« Opérations › Opération › Chantier ») :
  // retour à la fiche de l'opération ({ id }) ou à la liste ({ id: null }).
  // Reset après consommation.
  const [operationToOpen, setOperationToOpen] = useState(null);
  const ouvrirOperation = (operationId) => {
    setOperationToOpen({ id: operationId || null });
    setPage("operations");
  };

  // Navigation depuis « Heures des salariés » vers la Validation, préréglée sur
  // une date (raccourci pour aller valider un CR en attente). Reset après conso.
  const [validationDate, setValidationDate] = useState(null);
  const ouvrirValidation = (dateISO) => {
    setValidationDate(dateISO || null);
    setPage("validation");
  };

  // Aller-retour Chiffrage ↔ Bibliothèque (« Modifier matériaux » sur une ligne
  // d'ouvrage) : on ouvre la fiche de l'ouvrage dans la Bibliothèque en gardant
  // de quoi revenir sur LE chiffrage d'origine. Au retour, les lignes de ce
  // chiffrage issues de cet ouvrage sont réactualisées (voir PageInfoClient).
  const [biblioOuvrageToOpen, setBiblioOuvrageToOpen] = useState(null);  // ouvrage à ouvrir dans la Bibliothèque
  const [allerBiblio, setAllerBiblio] = useState(null);                  // { projetId, ouvrageBiblioId } en cours
  const [retourChiffrage, setRetourChiffrage] = useState(null);          // idem, consommé par le Chiffrage
  const ouvrirOuvrageBiblio = ({ ouvrageId, projetId }) => {
    if (!ouvrageId) return;
    setBiblioOuvrageToOpen(ouvrageId);
    setAllerBiblio({ projetId, ouvrageBiblioId: ouvrageId });
    setRetourChiffrage(null);
    setPage("bibliotheque");
  };
  const revenirAuChiffrage = () => {
    setRetourChiffrage(allerBiblio);
    setAllerBiblio(null);
    setBiblioOuvrageToOpen(null);
    setPage("info-client");
  };
  // Sortie de la Bibliothèque par le menu (sans « Revenir au chiffrage ») :
  // l'aller-retour est abandonné, aucune actualisation automatique.
  useEffect(() => {
    if (allerBiblio && page !== "bibliotheque") { setAllerBiblio(null); setBiblioOuvrageToOpen(null); }
  }, [page]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Config d'accès dynamique (rôles ↔ pages), chargée depuis planning_config.
  const [rolePagesEnBase, setRolePages] = useState(ROLE_PAGES_DEFAULT_RENOVATION);
  // Vrai dès que la config d'accès en base a répondu (page d'arrivée du jour).
  const [accesCharge, setAccesCharge] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadAccessConfig("renovation").then(({ rolePages: rp }) => {
      if (!cancelled) { setRolePages(rp); setAccesCharge(true); }
    });
    // Realtime : recharger si la matrice d'accès change en base
    const ch = supabase.channel("access-renovation")
      .on("postgres_changes",
          { event: "*", schema: "public", table: "planning_config", filter: "key=eq.access_pages_renovation" },
          () => loadAccessConfig("renovation").then(({ rolePages: rp }) => setRolePages(rp)))
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, []);
  // Une page inconnue de Rénovation (ex. « plan_v2 », passée dans l'espace
  // Profero Plan, encore listée dans planning_config.access_pages_renovation)
  // est ignorée : jamais ouverte, jamais proposée.
  // Pages propres à l'espace Énergie (Pôle Énergie, tâche 1.1) : ni dans
  // access.js ni en base ; ouvertes seulement dans l'espace Énergie, aux rôles
  // qui y entrent (src/Energie/pagesEnergie.mjs). Jamais dans Rénovation.
  // Pages par rôle de l'espace ouvert : celles de la configuration (base +
  // défauts de access.js), plus, dans Énergie seulement, ses pages propres
  // (Pôle Énergie, tâche 1.1 ; src/Energie/pagesEnergie.mjs). Rien de
  // propre à Énergie n'est jamais écrit en base ni dans access.js.
  const rolePages = useMemo(() => rolePagesPourEspace(rolePagesEnBase, espace), [rolePagesEnBase, espace]);
  // Pages propres à Énergie : ouvertes seulement dans l'espace Énergie, aux
  // rôles déclarés pour chaque page (pagesEnergie.mjs). Jamais dans Rénovation.
  const canAccess = (r, p) => estPageEnergie(p)
    ? peutOuvrirPageEnergie(r, p, espace)
    : estPageRenovation(p) && _canAccess(rolePages, r, p);

  // ── Notifications : cloche, et ouverture de l'écran d'une notification ──
  // L'application navigue par page (pas par adresse) : le lien d'une
  // notification (« /?page=alertes », « /?page=chantiers&chantier=… ») est
  // traduit par lienVersNavigation. Jamais de rechargement de page (il
  // interromprait une saisie, cf. src/pwa.js). Page non autorisée pour le
  // rôle ou lien « / » : on reste où l'on est.
  const boite = useBoiteNotifications(role!=="ouvrier");
  // Forme « /#page » aussi comprise (lien de la tâche 5 : « /#planning-commandes »).
  // Onglet de la fiche chantier demandé par un lien (« &onglet=facturation »),
  // lu à part : lienVersNavigation (partagé avec le serveur) reste inchangé.
  const ongletDuLien = (lien) => {
    const s = String(lien || "");
    const iQ = s.indexOf("?");
    if (iQ < 0) return null;
    try { return new URLSearchParams(s.slice(iQ + 1).split("#")[0]).get("onglet"); } catch { return null; }
  };
  const cibleDuLien = (lien) => {
    const n = lienVersNavigation(lien);
    if (n.page) return { ...n, onglet: ongletDuLien(lien) };
    const ancre = String(lien || "").split("#")[1] || "";
    return ancre ? lienVersNavigation(`/${ancre.replace(/^\/+/, "")}`) : n;
  };
  // Onglet de Rapprochement factures demandé par un lien (« &onglet=a_attribuer » :
  // notification F3, facture déposée par un sous-traitant). `n` change à chaque
  // demande, pour rouvrir l'onglet même si la page est déjà affichée.
  const [ongletRapprochementDemande, setOngletRapprochementDemande] = useState(null);
  const naviguerVersLien = (lien) => {
    const { page: cible, chantier, onglet } = cibleDuLien(lien);
    if (!cible || !canAccess(role, cible)) return;
    if (cible === "chantiers" && chantier) ouvrirFicheChantier(chantier, onglet);
    else {
      if (cible === "rapprochement" && onglet) setOngletRapprochementDemande((d) => ({ onglet, n: (d?.n || 0) + 1 }));
      setPage(cible);
    }
  };
  const naviguerRef = React.useRef(naviguerVersLien);
  naviguerRef.current = naviguerVersLien;
  // Message du service worker (public/push-sw.js) quand on touche une
  // notification alors que l'application est déjà ouverte.
  const rafraichirBoite = boite.rafraichir;
  useEffect(() => {
    if (role==="ouvrier" || typeof navigator==="undefined" || !("serviceWorker" in navigator)) return undefined;
    const surMessage = (ev) => {
      if (ev?.data?.type !== "profero-notification") return;
      naviguerRef.current(String(ev.data.url || "/"));
      rafraichirBoite();
    };
    navigator.serviceWorker.addEventListener("message", surMessage);
    return () => navigator.serviceWorker.removeEventListener("message", surMessage);
  }, [role, rafraichirBoite]);
  // Application ouverte PAR une notification (fenêtre neuve sur « /?page=… ») :
  // on se rend sur l'écran une fois, puis on retire page/chantier de l'adresse
  // (sans recharger) pour qu'un rafraîchissement ne ramène pas au même écran.
  useEffect(() => {
    if (role==="ouvrier") return;
    const params = new URLSearchParams(window.location.search);
    // « /#planning-commandes » : une ancre qui est un identifiant de page connu
    // de l'accès (jamais un jeton de connexion « #access_token=… », refusé par
    // lienVersNavigation), puis l'ancre est retirée de l'adresse.
    const ancre = window.location.hash.replace(/^#\/?/, "");
    if (!params.has("page") && ancre && lienVersNavigation(`/${ancre}`).page && PAGES_RENOVATION.some(p => p.id === ancre.toLowerCase())) {
      naviguerRef.current(`/#${ancre}`);
      try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`); } catch { /* adresse laissée telle quelle */ }
      return;
    }
    if (!params.has("page")) return;
    naviguerRef.current(`/?${params.toString()}`);
    params.delete("page"); params.delete("chantier"); params.delete("onglet");
    const reste = params.toString();
    try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${reste ? `?${reste}` : ""}${window.location.hash}`); } catch { /* adresse laissée telle quelle */ }
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // Page d'arrivée : l'app démarre sur "dashboard", mais un rôle restreint
  // (ex. une seule page autorisée) n'y a pas forcément accès et tomberait sur
  // « Accès refusé ». Dès que la config d'accès (re)charge, on bascule sur la
  // première page autorisée du rôle, dans l'ordre de référence de la branche.
  useEffect(() => {
    if (canAccess(role, page)) return;
    // Lot 5 : jamais la liste Chantiers comme page d'arrivée (hors menu).
    const premiere = PAGES_RENOVATION.map(p => p.id).filter(estPageDuMenu).find(id => canAccess(role, id));
    if (premiere) { navigationAuto.current = true; setPage(premiere); }
  }, [rolePages, role, page]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── Page d'arrivée du jour (organisation de la semaine, règle 5) ──
  // Aujourd'hui l'application s'ouvre toujours sur le tableau de bord (rien
  // n'est restauré de la session précédente), sauf lien explicite (« ?page=… »
  // ou « #page » : notification, favori) traité juste au-dessus. Si
  // l'organisation du jour indique une page d'arrivée autorisée pour le rôle
  // (mêmes pages que le menu : config en base + ajout automatique admin), on
  // l'ouvre à la place, une seule fois, et seulement si rien n'a été demandé
  // explicitement et que l'utilisateur n'a pas encore navigué. Sans
  // organisation, week-end, mode « ordre habituel aujourd'hui » : rien ne change.
  const orgJour = useOrganisationDuJour(profil);
  const [demandeExplicite] = useState(() => {
    try {
      const ancre = window.location.hash.replace(/^#\/?/, "").toLowerCase();
      return new URLSearchParams(window.location.search).has("page")
        || (ancre !== "" && PAGES_RENOVATION.some(p => p.id === ancre));
    } catch { return false; }
  });
  const navigationAuto = React.useRef(false);   // bascule automatique (page non autorisée), pas un choix de l'utilisateur
  const dejaNavigue = React.useRef(false);
  const vuePrecedente = React.useRef(`${ongletActif}:${page}`);
  useEffect(() => {
    const vue = `${ongletActif}:${page}`;
    if (vue === vuePrecedente.current) return;
    vuePrecedente.current = vue;
    if (navigationAuto.current) { navigationAuto.current = false; return; }
    dejaNavigue.current = true;
  }, [page, ongletActif]);
  useEffect(() => {
    if (pageDArriveeDecidee || !accesCharge || !profil || role==="ouvrier") return;
    pageDArriveeDecidee = true;
    const cible = pageAOuvrirAuDemarrage({
      pagesAutorisees: idsPagesDuMenu(role, rolePages),
      navOrder: orgJour.navOrder, dateIso: orgJour.date,
      demandeExplicite, dejaNavigue: dejaNavigue.current,
    });
    if (cible && canAccess(role, cible) && cible !== page) setPage(cible);
  }, [accesCharge, profil]);   // eslint-disable-line react-hooks/exhaustive-deps

  const loadData=useCallback(async()=>{
    setSyncing(true);
    try{
      const{data:cfg,error:cfgErr}=await supabase.from("planning_config").select("*");
      if(cfgErr)console.error("planning_config:",cfgErr.message);
      else if(cfg?.length)cfg.forEach(r=>{
        if(r.key==="ouvriers")setOuvriers(r.value);
        if(r.key==="taux_horaires")setTauxHoraires(r.value||{});
        if(r.key==="taux_mo_previsionnel")setTauxMOPrev(parseFloat(r.value)||0);
        if(r.key==="fg_taux_horaires")setTauxFG(Array.isArray(r.value)?r.value:null);
        if(r.key==="ouvrier_emails")setOuvrierEmails(r.value||{});
      });
      // Chantiers : table public.chantiers (Refonte Opérations, lot 1), plus le
      // bloc planning_config "chantiers" (devenu une copie tenue par la base).
      setChantiers(await chargerChantiers());
      setChantiersLus(true);
      const{data:cd}=await supabase.from("planning_cells").select("*").eq("week_id",weekId);
      if(cd){const m={};cd.forEach(r=>{m[`${r.chantier_id}_${r.jour}`]={planifie:r.planifie||"",reel:r.reel||"",ouvriers:r.ouvriers||[],vehicules:r.vehicules||[],taches:r.taches||[]};});setCells(m);}
      const{data:vh}=await supabase.from("vehicules").select("*").order("nom");
      if(vh)setVehicules(vh);
      const{data:comd}=await supabase.from("planning_commandes").select("*").eq("week_id",weekId);
      if(comd){const m={};comd.forEach(r=>{m[r.chantier_id]=r.contenu||"";});setCommandes(m);}
      const{data:nd}=await supabase.from("planning_notes").select("*");
      if(nd){const m={};nd.forEach(r=>{m[r.chantier_id]=r.contenu||"";});setNotesData(m);}
      setConnected(true);setLastSync(new Date());
    }catch(e){console.error(e);}
    setSyncing(false);
  },[weekId]);

  useEffect(()=>{loadData();},[loadData]);

  useEffect(()=>{
    const ch=supabase.channel(`planning-${weekId}`)
      .on("postgres_changes",{event:"*",schema:"public",table:"planning_cells",filter:`week_id=eq.${weekId}`},p=>{
        const r=p.new||p.old;if(!r)return;
        const key=`${r.chantier_id}_${r.jour}`;
        if(p.eventType==="DELETE")setCells(prev=>{const n={...prev};delete n[key];return n;});
        else setCells(prev=>({...prev,[key]:{planifie:r.planifie||"",reel:r.reel||"",ouvriers:r.ouvriers||[],vehicules:r.vehicules||[],taches:r.taches||[]}}));
        setLastSync(new Date());
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"planning_config"},p=>{
        const r=p.new;if(!r)return;
        // Écho de notre propre écriture : l'ignorer. Sinon une valeur partie il
        // y a quelques centaines de ms revient écraser ce que l'utilisateur est
        // en train de taper (champ qui « revient en arrière »).
        if(estEchoConfigLocal(r.key))return;
        if(r.key==="ouvriers")setOuvriers(r.value);
        if(r.key==="taux_horaires")setTauxHoraires(r.value||{});
        if(r.key==="taux_mo_previsionnel")setTauxMOPrev(parseFloat(r.value)||0);
        if(r.key==="fg_taux_horaires")setTauxFG(Array.isArray(r.value)?r.value:null);
        if(r.key==="ouvrier_emails")setOuvrierEmails(r.value||{});
        setLastSync(new Date());
      })
      .subscribe();
    return()=>supabase.removeChannel(ch);
  },[weekId]);

  // Chantiers modifiés par un collègue : relus depuis la table (temps réel).
  useEffect(()=>abonnerChantiersOperations(({chantiers:liste})=>{
    if(Array.isArray(liste)){setChantiers(liste);setLastSync(new Date());}
  },"app-chantiers"),[]);

  const saveConfig=async(key,value)=>{
    // Opérations et chantiers ne sont plus des blocs planning_config : ils
    // s'écrivent ligne par ligne dans leurs tables (seuls les éléments
    // modifiés partent). Les écrans qui appellent saveConfig("chantiers", …)
    // ou saveConfig("operations", …) n'ont pas à le savoir.
    if(key==="chantiers"){
      const r=await sauverChantiers(value);
      // Nouveau chantier : la base lui a peut-être créé son opération → relire.
      if(r?.inserts)setChantiers(await chargerChantiers());
      // Résultat renvoyé (erreurs comprises) : la fiche chantier en a besoin
      // pour ne verrouiller la fiche sécurité qu'après un statut enregistré.
      return r;
    }
    if(key==="operations"){await sauverOperations(value?.items);return;}
    // On borne la fenêtre d'écho AVANT l'envoi (l'événement peut arriver très
    // vite) et APRÈS la réponse (il arrive le plus souvent à ce moment-là).
    marquerEcritureConfig(key);
    const{error}=await supabase.from("planning_config")
      .upsert({key,value,updated_at:new Date().toISOString()},{onConflict:"key"});
    marquerEcritureConfig(key);
    if(error){
      console.error("saveConfig:",error.message);
      setTimeout(()=>{
        marquerEcritureConfig(key);
        supabase.from("planning_config").upsert({key,value,updated_at:new Date().toISOString()},{onConflict:"key"})
          .then(()=>marquerEcritureConfig(key));
      },1000);
    }
  };

  // Même enregistrement, vu depuis une page de l'espace : la liste des
  // chantiers reçoit les chantiers de l'autre espace à leur place, pour que
  // l'ordre enregistré ne change pas (un chantier absent n'est jamais
  // supprimé : chantiersDonnees.js).
  const saveConfigEspace=(key,value)=>saveConfig(key,key==="chantiers"?reintegrerChantiersMasques(chantiersRef.current,value,espace):value);
  // Fiche d'un chantier qui n'est pas dans la liste de l'espace (case clim
  // cochée / décochée à l'instant, ou lien venu d'ailleurs) : la fiche dit où
  // il est suivi, et propose de le remettre ici (erreur de case).
  const chantierHorsEspace=(id)=>{
    const ex=explicationChantierHorsEspace({chantiers:chantiersRef.current,id,espace,peutOuvrirEnergie:aAccesProferoEnergie(profil)});
    if(!ex)return null;
    const remettre=ex.remettre?async()=>{
      const u=chantiersRef.current.map(c=>String(c.id)===String(id)?{...c,est_clim:espaceEnergie}:c);
      setChantiers(u);
      const r=await saveConfig("chantiers",u);
      const erreurs=Array.isArray(r?.erreurs)?r.erreurs:[];
      return erreurs.length?{ok:false,erreur:erreurs.join(" ; ")}:{ok:true,erreur:null};
    }:null;
    return{texte:ex.texte,libelleRemettre:ex.remettre,remettre};
  };
  const bandeauEspace=bandeauEspaceChantiers({espace,chantiers,lus:chantiersLus});

  const ROLE_LABELS={admin:"Administrateur",conducteur:"Conducteur de travaux",commercial:"Commercial",comptable:"Comptable",charge_affaires:"Chargé d'affaires"};

  const css=`
    @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@400;600;700;800&display=swap');
    *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Barlow Condensed','Arial Narrow',sans-serif;background:${T.bg};color:${T.text};min-height:100vh}
    ::-webkit-scrollbar{width:6px;height:6px}::-webkit-scrollbar-track{background:${T.bg}}::-webkit-scrollbar-thumb{background:${T.scrollThumb};border-radius:3px}
    textarea,input,select{outline:none;font-family:inherit}
    .cell{background:${T.card};border:1px solid ${T.border};border-radius:8px;padding:8px 10px;min-height:70px;cursor:pointer;transition:all .15s}
    .cell:hover{background:${T.cardHover};border-color:${T.borderHover};transform:translateY(-1px);box-shadow:0 4px 12px rgba(0,0,0,0.15)}
    .cell:hover .cell-add-hint{opacity:.4!important}
    .cell.filled{background:${T.cardFill}}
    .tab{padding:8px 18px;border:none;border-radius:6px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;letter-spacing:.5px;text-transform:uppercase;transition:all .15s}
    .tab.on{background:${T.accent};color:#111;font-weight:800}
    .tab.off{background:${T.card};color:${T.textSub};border:1px solid ${T.border}}
    .tab.off:hover{background:${T.cardHover};color:${T.text}}
    .btn-p{background:${T.accent};color:#111;border:none;border-radius:6px;padding:9px 18px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer}
    .btn-g{background:transparent;color:${T.textSub};border:1px solid ${T.border};border-radius:6px;padding:8px 16px;font-family:inherit;font-size:13px;cursor:pointer}
    .btn-g:hover{background:${T.cardHover};color:${T.text}}
    .btn-d{background:transparent;color:#e05c5c;border:1px solid rgba(224,92,92,0.3);border-radius:6px;padding:5px 10px;font-family:inherit;font-size:12px;cursor:pointer}
    .navbtn{background:${T.card};border:1px solid ${T.border};color:${T.text};border-radius:6px;padding:6px 14px;font-family:inherit;font-size:18px;cursor:pointer}
    .navbtn:hover{background:${T.cardHover}}
    .dot-pulse{width:8px;height:8px;border-radius:50%;background:#50c878;display:inline-block;animation:pulse 2s infinite}
    @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
    @keyframes moreSheetFadeIn{from{opacity:0}to{opacity:1}}
    @keyframes moreSheetSlideUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
    .ac{background:${T.surface};border:1px solid ${T.border};border-radius:12px;padding:22px;margin-bottom:14px}
    .ar{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid ${T.border}}
    .ar:last-child{border-bottom:none}
    .ti{background:${T.card};border:1px solid ${T.border};border-radius:6px;padding:8px 12px;color:${T.text};font-family:inherit;font-size:14px;flex:1}
    .ti:focus{border-color:${T.accent}}
    .atab{padding:8px 16px;border:none;border-radius:6px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;letter-spacing:.5px;text-transform:uppercase}
    .atab.on{background:${T.accent};color:#fff}
    .atab.off{background:transparent;color:${T.textSub}}
    .atab.off:hover{color:${T.text}}
    .cdot{width:22px;height:22px;border-radius:50%;cursor:pointer;transition:transform .1s;flex-shrink:0}
    .cdot:hover{transform:scale(1.2)}
    .cdot.sel{outline:3px solid ${T.accent};outline-offset:2px}
    .ib{background:transparent;border:none;cursor:pointer;font-size:14px;padding:2px 3px;opacity:.6;color:${T.text}}
    .ib:hover{opacity:1}
    .bottom-nav-mobile{display:none!important}
    .mobile-only{display:none!important}

    @media (max-width: 767px) {
      /* ============== STRUCTURE GLOBALE ============== */
      .app-sidebar{display:none!important}
      .bottom-nav-mobile{display:flex!important;position:fixed;bottom:0;left:0;right:0;z-index:200;
        background:#16181d;border-top:2px solid #FFC200;align-items:stretch;
        padding-bottom:env(safe-area-inset-bottom)}
      .desktop-only{display:none!important}
      .mobile-only{display:flex!important}
      .page-content-area{padding-bottom:70px!important}
      .page-padding{padding:14px 12px!important}

      /* ============== TOPBAR ============== */
      .app-topbar{display:flex!important;padding:8px 12px!important;gap:8px!important}
      .topbar-logo-mobile{display:block!important}
      .topbar-text-desktop{display:none!important}
      .topbar-sync{padding:3px 8px!important;font-size:11px!important;gap:4px!important}
      .topbar-sync-time{display:none!important}
      .topbar-user-info{display:none!important}
      .topbar-portail-btn{padding:5px 8px!important;font-size:11px!important}
      .topbar-portail-btn-text{display:none!important}
      .topbar-theme-btn{padding:4px 8px!important;font-size:15px!important}
      .topbar-logout-btn{padding:5px 8px!important;font-size:11px!important}
      .topbar-logout-btn-text{display:none!important}
      /* 12/12/2026 : sur téléphone les boutons du haut débordaient de l'écran
         (thème et déconnexion coupés). Logo plus petit, point vert seul pour
         « En ligne » (le libellé reste au survol), boutons plus serrés. */
      .topbar-logo-mobile{height:30px!important;max-width:118px;flex-shrink:1;min-width:0}
      .topbar-sync{font-size:0!important;padding:6px!important;gap:0!important}
      .topbar-actions{gap:6px!important;flex-shrink:0}
      .app-topbar .topbar-actions .btn-g{padding:8px 9px!important;min-height:40px!important}

      /* ============== HEADERS DE PAGES ============== */
      .page-header{padding:12px 14px!important;flex-wrap:wrap!important;gap:8px!important}
      .planning-header{padding:10px 12px!important;flex-wrap:wrap;gap:8px!important}
      .planning-title{font-size:14px!important;letter-spacing:.5px!important}
      .navbtn-today{display:none!important}
      .btn-print{display:none!important}

      /* ============== DASHBOARD ============== */
      .dashboard-row-1,.dashboard-row-2,.dashboard-row{grid-template-columns:1fr!important;gap:12px!important}
      .dash-stats-grid{grid-template-columns:repeat(2,1fr)!important;gap:8px!important}
      .dash-agenda-grid{grid-template-columns:1fr!important}

      /* ============== MODALES (bottom sheet) ============== */
      .cell-modal-backdrop,.modal-backdrop{align-items:flex-end!important;padding:0!important}
      .cell-modal-box,.modal-box{border-radius:20px 20px 0 0!important;max-height:94vh!important;max-width:100%!important;width:100%!important}
      .cell-modal-body,.modal-body-grid{grid-template-columns:1fr!important}
      .cm-body-left{border-right:none!important;padding:16px!important}

      /* ============== FENÊTRES : règle commune (contrat vague 2) ==============
         À poser en plus des styles existants : "fenetre-mobile-fond" sur le fond
         de la fenêtre, "fenetre-mobile" sur sa boîte. Sur téléphone, la fenêtre
         monte du bas, prend toute la largeur et défile à l'intérieur. Aucun
         effet sur ordinateur (règles définies seulement dans ce bloc). Les
         !important l'emportent sur les styles écrits dans le JSX. */
      .fenetre-mobile-fond{align-items:flex-end!important;padding:0!important}
      .fenetre-mobile{width:100%!important;max-width:100%!important;max-height:92dvh!important;overflow-y:auto!important;border-radius:16px 16px 0 0!important;margin:0!important}

      /* ============== TABS ============== */
      .tab{padding:7px 12px!important;font-size:12px!important;letter-spacing:.3px!important}
      .atab{padding:6px 10px!important;font-size:11px!important}
      .tabs-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;flex-wrap:nowrap!important;white-space:nowrap}
      .tabs-scroll::-webkit-scrollbar{display:none}

      /* ============== TABLEAUX ============== */
      .table-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
      table{font-size:12px!important}
      .hide-on-mobile{display:none!important}

      /* ============== GRILLES → COLONNE UNIQUE ============== */
      .responsive-grid,.responsive-grid-2,.responsive-grid-3,.responsive-grid-4{grid-template-columns:1fr!important;gap:10px!important}
      .responsive-row{flex-direction:column!important;align-items:stretch!important;gap:8px!important}

      /* ============== FORMULAIRES TACTILES ============== */
      .ti,input[type="text"],input[type="email"],input[type="password"],input[type="number"],input[type="date"],input[type="tel"],input[type="url"],select,textarea{
        font-size:16px!important;
        min-height:42px;
        /* Seulement le retrait vertical : le retrait gauche/droit écrit par
           chaque champ est conservé (icône dans une liste ou un champ). */
        padding-top:10px!important;
        padding-bottom:10px!important;
      }
      textarea{min-height:80px!important}
      .btn-p,.btn-g,.btn-d{min-height:40px;padding:10px 16px!important;font-size:14px!important}
      .navbtn{min-height:38px;min-width:38px;padding:6px 12px!important;font-size:18px!important}

      /* ============== CARTES ============== */
      .ac{padding:14px!important;margin-bottom:10px!important;border-radius:10px!important}

      /* ============== ÉLÉMENTS À MASQUER PAR DÉFAUT ============== */
      .desktop-toolbar{display:none!important}

      /* ============== ÉTATS FINANCIERS ============== */
      /* Grosses matrices déjà scrollables (overflowX) ; on empile les grilles KPI. */
      .ef-kpis{grid-template-columns:repeat(2,1fr)!important;gap:8px!important}
      .ef-grid-4{grid-template-columns:repeat(2,1fr)!important;gap:8px!important}

      /* ============== PHASAGE V2 (drill-down mobile) ============== */
      /* 3 colonnes Lots/Ouvrages/Tâches → un seul panneau à la fois selon la
         sélection (classe show-* posée par le composant), avec bouton retour. */
      .p2-cols{grid-template-columns:1fr!important}
      .p2-cols .p2-pane{display:none!important;border-right:none!important}
      .p2-cols.show-lots .p2-pane-lots{display:flex!important}
      .p2-cols.show-ouvrages .p2-pane-ouvrages{display:flex!important}
      .p2-cols.show-taches .p2-pane-taches{display:flex!important}

      /* ============== COMMANDES ============== */
      /* Grande table commandes : le wrapper coupe (overflow:hidden) → scroll horizontal */
      .cmd-table-wrapper{overflow-x:auto!important;-webkit-overflow-scrolling:touch}
      .cmd-table-wrapper table{min-width:720px!important}
      /* Modale d'import + conversion demande : grilles repliées en colonne */
      .cmd-import-globals,.cmd-import-row1,.cmd-import-row2,.cmd-convert-grid{grid-template-columns:1fr!important}

      /* ============== ÉQUIPE — BILAN SEMAINE ============== */
      .bilan-header{flex-wrap:wrap!important;padding:16px!important;gap:10px!important}
      .bilan-header-actions{flex-wrap:wrap!important;gap:12px!important;width:100%!important;justify-content:space-between!important}

      /* ============== IFRAMES ============== */
      iframe{max-width:100%!important}

      /* ============== SOCLE MOBILE (12/12/2026) ============== */
      /* Barre du bas : sa hauteur + la zone de sécurité de l'iPhone. */
      .page-content-area{padding-bottom:calc(70px + env(safe-area-inset-bottom))!important}
      /* Cadre de chaque onglet : un contenu large (tableau) ne doit jamais
         élargir la page au-delà de l'écran. Téléphone uniquement. */
      .onglet-contenu>*{min-width:0;min-height:0}
      /* Pages qui défilent elles-mêmes (conteneur racine en overflow-y:auto,
         hors mises en page flex/grid) : espace libre en fin de page pour que
         les derniers boutons puissent remonter au-dessus de la bulle
         « Mes tâches ». N'ajoute aucun défilement. */
      .onglet-contenu>[style*="overflow-y: auto"]:not([style*="display: flex"]):not([style*="display: grid"])::after{content:"";display:block;height:60px}
      /* Champs sans type explicite, recherche, heure… : 16 px pour éviter le
         zoom automatique d'iOS à la saisie (les autres sont réglés plus haut). */
      input:not([type]),input[type="search"],input[type="time"],input[type="datetime-local"],input[type="month"],input[type="week"]{font-size:16px!important}
      /* Boutons de fermeture des fenêtres : cible au doigt ≥ 40 px. */
      button[aria-label="Fermer"],button[title="Fermer"]{min-width:40px;min-height:40px;align-items:center;justify-content:center}
      /* Boutons de la barre du haut (portail, aide, cloche, déconnexion). */
      .app-topbar .topbar-actions button{min-height:40px!important;min-width:40px}
      /* Suggestions de matériaux : la page n'avait pas de défilement propre. */
      .suggestions-mat-defil{overflow-y:auto!important;align-items:flex-start!important;padding:14px 12px 84px}
      .suggestions-mat-defil>*{flex:1;min-width:0}
      /* Guide ouvrages : hauteur de la zone visible (pas de l'écran entier),
         sinon le bas du guide passait sous la barre de navigation. */
      .guide-ouvrages-page{height:auto!important;flex:1;min-height:0}
      /* Kit mobile partagé (src/mobileUI.jsx) : textes ≥ 12 px, titres et
         résumés de section qui passent à la ligne, onglets ≥ 40 px. */
      .mui-stat-libelle,.mui-stat-sous,.mui-onglet-compteur{font-size:12px!important}
      .mui-section-titre{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
      .mui-section-droite{flex-shrink:1;min-width:0;max-width:50%}
      .mui-section-droite svg{flex-shrink:0}
      .mui-section-resume{line-height:1.2!important;text-align:right;overflow-wrap:anywhere;min-width:0}
      .mui-onglet{min-height:40px}
      /* Liens / boutons du petit texte au-dessus du titre (MobileHero). */
      .mui-hero-surtitre a,.mui-hero-surtitre button{display:inline-flex;align-items:center;min-height:40px}
      /* Pastilles d'onglet partagées (MenuOngletsHorizontal) ≥ 40 px. */
      .moh-onglet{min-height:40px}
    }

    @media (max-width: 380px) {
      .tab{padding:6px 8px!important;font-size:11px!important}
      .planning-title{font-size:12px!important}
    }
  `;

  return(
    <div style={{display:"flex",height:"100vh",overflow:"hidden"}}>
      <style>{css}</style>
      <div className="app-sidebar"><Sidebar
        page={page} setPage={setPage} T={T} role={role} rolePages={rolePages} branch={espaceEnergie?BRANCHE_ENERGIE:"renovation"} onOuvrirDansNouvelOnglet={ouvrirOnglet}
        onNouvelOnglet={onglets.length<2?()=>ouvrirOnglet("dashboard"):null}
        profil={profil} theme={theme} setTheme={setTheme}
        onLogout={onLogout} onOuvrirProfil={role!=="ouvrier"?()=>setProfilOuvert(true):null}
        cloche={role!=="ouvrier"?<BoutonCloche boite={boite} variante="barre" T={T} onOuvrir={()=>setBoiteOuverte(true)}/>:null}
        peutChangerBranche={peutChangerBranche} onRetourPortail={onRetourPortail}
        syncing={syncing} connected={connected} lastSync={lastSync}
      /></div>
      <div style={{flex:1,display:"flex",flexDirection:"column",minWidth:0,overflow:"hidden"}}>
        <div className="app-topbar" style={{background:T.surface,borderBottom:`2px solid ${accEspace.accent}`,padding:"8px 28px",alignItems:"center",gap:12,flexShrink:0,display:"none"}}>
          <img src={logoEspace.h} alt={logoEspace.alt} className="topbar-logo-mobile" style={{height:36,objectFit:"contain",display:"none"}}/>
          <div className="topbar-text-desktop" style={{fontSize:11,fontWeight:700,letterSpacing:2,color:espaceEnergie?accEspace.accentLight:"rgba(255,194,0,0.5)",textTransform:"uppercase"}}>
            {logoEspace.texte}
          </div>
          <div className="topbar-sync" style={{display:"flex",alignItems:"center",gap:6,padding:"4px 10px",background:T.card,borderRadius:8,fontSize:12,color:T.textSub,whiteSpace:"nowrap"}}>
            {syncing
              ?<><span style={{width:8,height:8,borderRadius:"50%",background:"#f5a623",display:"inline-block"}}/> Sync…</>
              :connected
                ?<><span className="dot-pulse"/>{" "}En ligne <span className="topbar-sync-time">{lastSync?`· ${lastSync.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}`:""}</span></>
                :<><span style={{width:8,height:8,borderRadius:"50%",background:"#e05c5c",display:"inline-block"}}/> Hors ligne</>
            }
          </div>
          <div className="topbar-actions" style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:10}}>
            <div className="topbar-user-info" style={{textAlign:"right",display:"flex",flexDirection:"column",gap:1}}>
              <span style={{fontSize:13,fontWeight:700,color:T.text}}>{profil?.nom||user?.email}</span>
              <span style={{fontSize:10,letterSpacing:1.5,textTransform:"uppercase",color:"rgba(255,194,0,0.6)"}}>{ROLE_LABELS[role]||role}</span>
            </div>
            {peutChangerBranche&&(
              <button onClick={onRetourPortail} title="Retour au portail" className="topbar-portail-btn" style={{
                display:"inline-flex",alignItems:"center",gap:6,
                background:"rgba(255,194,0,0.08)",border:"1px solid rgba(255,194,0,0.2)",
                borderRadius:6,padding:"6px 12px",color:"rgba(255,194,0,0.85)",fontSize:12,
                cursor:"pointer",fontFamily:"inherit",fontWeight:600,letterSpacing:.3,
              }}>
                <Icon as={LayoutGrid} size={14}/>
                <span className="topbar-portail-btn-text">Portail</span>
              </button>
            )}
            <BoutonAide page={page} T={T} branch={branch}/>
            {role!=="ouvrier"&&<BoutonCloche boite={boite} variante="haut" T={T} onOuvrir={()=>setBoiteOuverte(true)}/>}
            {role!=="ouvrier"&&(
              <button className="btn-g topbar-profil-btn" title="Mon profil · notifications, mon organisation" aria-label="Mon profil · notifications, mon organisation" onClick={()=>setProfilOuvert(true)} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",padding:"6px 10px"}}>
                <Icon as={Smartphone} size={16}/>
              </button>
            )}
            <button className="btn-g topbar-theme-btn" title={theme==="dark"?"Passer en thème clair":"Passer en thème sombre"} onClick={()=>{setTheme(t=>t==="dark"?"light":"dark");localStorage.setItem("theme",theme==="dark"?"light":"dark");}} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",padding:"6px 10px"}}>
              <Icon as={theme==="dark"?Sun:Moon} size={16}/>
            </button>
            <button onClick={onLogout} title="Se déconnecter" className="topbar-logout-btn" style={{display:"inline-flex",alignItems:"center",gap:6,background:"rgba(224,92,92,0.1)",border:"1px solid rgba(224,92,92,0.25)",borderRadius:6,padding:"6px 12px",color:"#e05c5c",fontSize:13,cursor:"pointer",fontFamily:"inherit",fontWeight:600}}>
              <Icon as={LogOut} size={14}/>
              <span className="topbar-logout-btn-text">Déconnexion</span>
            </button>
          </div>
        </div>
        {/* Bandeau de l'espace (projet profero-energie, tâche 3) : copie de
            secours sans l'information clim, ou espace Énergie sans chantier
            clim. Une impossibilité reste visible, jamais une page vide ambiguë. */}
        {bandeauEspace && (
          <div data-energie-bandeau role="status" style={{flexShrink:0,padding:"8px 20px",background:bandeauEspace.ton==="alerte"?"rgba(224,92,92,0.12)":accEspace.bg20,borderBottom:`1px solid ${bandeauEspace.ton==="alerte"?"rgba(224,92,92,0.35)":accEspace.border}`,color:T.text,fontSize:13,fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:8,height:8,borderRadius:"50%",background:bandeauEspace.ton==="alerte"?"#e05c5c":accEspace.accent,display:"inline-block",flexShrink:0}}/>
            {bandeauEspace.texte}
          </div>
        )}
        {/* Barre d'onglets masquée tant qu'il n'y a qu'un onglet : le « + » du pied de menu la fait apparaître. */}
        {onglets.length>1 && <BarreOnglets onglets={onglets} actifId={ongletActif} onSelect={setOngletActif} onFermer={fermerOnglet} onNouveau={()=>ouvrirOnglet("dashboard")} labels={LABELS_PAGES} T={T} acc={getBranchAccent("renovation")}/>}
        <div className="page-content-area" style={{flex:1,display:"flex",minHeight:0,overflow:"hidden"}}>
          <Suspense fallback={<PageLoader T={T}/>}>
          {onglets.map(o=>{
            const p=o.page, actif=o.id===ongletActif;
            return (
              <div key={o.id} className="onglet-contenu" style={{flex:1,display:actif?"flex":"none",minWidth:0,minHeight:0,overflow:"hidden"}}>
          {p==="chantiers"          && (canAccess(role,"chantiers")          ? <PageChantiers chantiers={chantiersEspace} setChantiers={setChantiersEspace} saveConfig={saveConfigEspace} chantierHorsEspace={chantierHorsEspace} tauxHoraires={tauxHoraires} tauxMOPrev={tauxMOPrev} tauxFG={tauxFG} T={T} profil={profil} initialSelectedId={actif?chantierToOpen:null} ongletDemande={actif?ongletFicheToOpen:null} onSelectionConsumed={() => { setChantierToOpen(null); setOngletFicheToOpen(null); }} onOuvrirOperation={canAccess(role,"operations") ? ouvrirOperation : null} onOuvrirPhasage={canAccess(role,"phasage-v2") ? ouvrirPhasageChantier : null} peutVoirTodos={canAccess(role,"notes-todo")}/> : <AccesRefuse T={T} page="chantiers"/>)}
          {p==="dashboard"          && (canAccess(role,"dashboard")          ? <PageDashboard chantiers={chantiersExploitation} referentielChantiers={chantiersEspace} chantiersHorsEspace={chantiersHorsEspace} cells={cells} commandes={commandes} notesData={notesData} weekId={weekId} T={T} profil={profil} pageAutorisee={(id)=>canAccess(role,id)} onOuvrirPage={setPage} onOuvrirChantier={canAccess(role,"operations")&&canAccess(role,"chantiers") ? ouvrirFicheChantier : null}/> : <AccesRefuse T={T} page="dashboard"/>)}
          {(p==="planning"||p==="planning-mensuel") && (
            // 12/12/2026 : le Planning mensuel n'est plus dans le menu ; onglets « Semaine · Mois » en tête du Planning.
            <div style={{flex:1,display:"flex",flexDirection:"column",minWidth:0,minHeight:0}}>
              <div style={{padding:"12px 24px 0",flexShrink:0}}><OngletsPlanning T={T} acc={getBranchAccent(branch)} page={p} setPage={setPage} peutOuvrir={(id)=>canAccess(role,id)}/></div>
              <div style={{flex:1,display:"flex",minWidth:0,minHeight:0,overflow:"hidden"}}>
            {p==="planning"           && (canAccess(role,"planning")           ? <PagePlanning chantiers={chantiersExploitation} ouvriers={ouvriers} ouvrierEmails={ouvrierEmails} vehicules={vehicules} cells={cells} setCells={setCells} commandes={commandes} setCommandes={setCommandes} notesData={notesData} setNotesData={setNotesData} weekId={weekId} view={view} setView={setView} year={year} week={week} setYear={setYear} setWeek={setWeek} T={T}/> : <AccesRefuse T={T} page="planning"/>)}
            {p==="planning-mensuel"   && (canAccess(role,"planning-mensuel")   ? <PagePlanningMensuel T={T} chantiers={chantiersExploitation}/> : <AccesRefuse T={T} page="planning-mensuel"/>)}
              </div>
            </div>
          )}
          {p==="notes-ouvriers"     && (canAccess(role,"notes-ouvriers")     ? <PageNotesOuvriers T={T} branch={branch} chantiers={chantiersExploitation} onOuvrirChantier={(id)=>ouvrirFicheChantier(id)}/> : <AccesRefuse T={T} page="notes-ouvriers"/>)}
          {p==="notes-todo"         && (canAccess(role,"notes-todo")         ? <PageNotesEtTodo T={T} profil={profil} chantiers={chantiersExploitation}/> : <AccesRefuse T={T} page="notes-todo"/>)}
          {p==="commandes"          && (canAccess(role,"commandes")          ? <PageCommandes chantiers={chantiersExploitation} T={T}/> : <AccesRefuse T={T} page="commandes"/>)}
          {p==="capture-cmd"        && (canAccess(role,"capture-cmd")        ? <PageCaptureCommandeMobile chantiers={chantiersExploitation} T={T} branch={branch} profil={profil} onOuvrirPage={(cible)=>{ if (canAccess(role,cible)) setPage(cible); }}/> : <AccesRefuse T={T} page="capture-cmd"/>)}
          {p==="rapprochement"      && (canAccess(role,"rapprochement")      ? <PageRapprochementFactures T={T} branch={branch} profil={profil} ongletDemande={ongletRapprochementDemande} chantiers={chantiersExploitation} pageAutorisee={(id)=>canAccess(role,id)} onOuvrirPage={(cible)=>{ if (canAccess(role,cible)) setPage(cible); }}/> : <AccesRefuse T={T} page="rapprochement"/>)}
          {p==="encours-fournisseurs" && (canAccess(role,"encours-fournisseurs") ? <PageEncoursFournisseurs T={T} branch={branch}/> : <AccesRefuse T={T} page="encours-fournisseurs"/>)}
          {p==="bl-en-attente"     && (canAccess(role,"bl-en-attente")      ? <PageBlEnAttente T={T} branch={branch}/> : <AccesRefuse T={T} page="bl-en-attente"/>)}
          {p==="banque"            && (canAccess(role,"banque")             ? <PageBanque T={T} branch={branch}/> : <AccesRefuse T={T} page="banque"/>)}
          {p==="justificatifs-entreprise" && (canAccess(role,"justificatifs-entreprise") ? <PageJustificatifsEntreprise T={T} branch={branch} profil={profil}/> : <AccesRefuse T={T} page="justificatifs-entreprise"/>)}
          {p==="planning-commandes" && (canAccess(role,"planning-commandes") ? <PagePlanningCommandes chantiers={chantiersExploitation} T={T} branch={branch} profil={profil}/> : <AccesRefuse T={T} page="planning-commandes"/>)}
          {p==="equipe"             && (canAccess(role,"equipe")             ? <PageEquipe chantiers={chantiersExploitation} ouvriers={ouvriers} weekId={weekId} cells={cells} T={T} onOuvrirBilan={()=>setPage("bilan-semaine")} onOuvrirQualite={canAccess(role,"qualite-cr") ? ()=>setPage("qualite-cr") : null}/> : <AccesRefuse T={T} page="equipe"/>)}
          {p==="qualite-cr"         && (canAccess(role,"qualite-cr")         ? <PageQualiteComptesRendus T={T} branch={branch}/> : <AccesRefuse T={T} page="qualite-cr"/>)}
          {p==="inventaire-equipes" && (canAccess(role,"inventaire-equipes") ? <PageInventaireEquipes T={T} branch={branch} ouvriers={ouvriers} profil={profil}/> : <AccesRefuse T={T} page="inventaire-equipes"/>)}
          {p==="bilan-semaine"      && (canAccess(role,"bilan-semaine")      ? <PageBilanPeriode chantiers={chantiersExploitation} chantiersHorsEspace={chantiersHorsEspace} T={T}/> : <AccesRefuse T={T} page="bilan-semaine"/>)}
          {p==="alertes"            && (canAccess(role,"alertes")            ? <PageAlertes T={T} referentielChantiers={chantiersEspace} chantiersHorsEspace={chantiersHorsEspace} onOuvrirChantier={(a)=>ouvrirFicheChantier(a.chantierId,"financier")}/> : <AccesRefuse T={T} page="alertes"/>)}
          {p==="retours-terrain"    && (canAccess(role,"retours-terrain")    ? <PageRetoursTerrain T={T} branch={branch}/> : <AccesRefuse T={T} page="retours-terrain"/>)}
          {p==="validation"         && (canAccess(role,"validation")         ? <PageValidation chantiers={chantiersExploitation} ouvriers={ouvriers} tauxHoraires={tauxHoraires} T={T} branch={branch} profil={profil} initialDate={actif?validationDate:null} onInitialDateConsumed={() => setValidationDate(null)}/> : <AccesRefuse T={T} page="validation"/>)}
          {p==="heures-salaries"    && (canAccess(role,"heures-salaries")    ? <PageHeuresSalaries chantiers={chantiersExploitation} ouvriers={ouvriers} tauxHoraires={tauxHoraires} T={T} onGoToValidation={ouvrirValidation}/> : <AccesRefuse T={T} page="heures-salaries"/>)}
          {p==="plans"              && (canAccess(role,"plans")              ? <PagePlans T={T} chantiers={chantiersExploitation} branch={branch}/> : <AccesRefuse T={T} page="plans"/>)}
          {p==="phasage-v2"         && (canAccess(role,"phasage-v2")         ? <PagePhasageV2 chantiers={chantiersExploitation} ouvriers={ouvriers} tauxHoraires={tauxHoraires} tauxMOPrev={tauxMOPrev} tauxFG={tauxFG} T={T} branch={branch} profil={profil} onOuvrirOperation={canAccess(role,"operations") ? ouvrirOperation : null} onOuvrirChantier={canAccess(role,"chantiers") ? ouvrirFicheChantier : null}/> : <AccesRefuse T={T} page="phasage-v2"/>)}
          {p==="operations"         && (canAccess(role,"operations")         ? <PageOperations chantiers={chantiersEspace} setChantiers={setChantiersEspace} saveConfig={saveConfigEspace} profil={profil} T={T} branch={branch} onOpenChantier={canAccess(role,"chantiers") ? ouvrirFicheChantier : null} onOuvrirPhasage={canAccess(role,"phasage-v2") ? ouvrirPhasageChantier : null} onOuvrirAdmin={canAccess(role,"admin") ? ()=>setPage("admin") : null} peutCreer={canAccess(role,"admin")||role==="conducteur"||role==="charge_affaires"} peutPlanifier={canAccess(role,"planning")} peutVoirTodos={canAccess(role,"notes-todo")} operationDemandee={actif?operationToOpen:null} onOperationConsumed={()=>setOperationToOpen(null)}/> : <AccesRefuse T={T} page="operations"/>)}
          {p==="bibliotheque"       && (canAccess(role,"bibliotheque")       ? <PageBibliotheque T={T} branch={branch} initialOuvrageId={actif?biblioOuvrageToOpen:null} onOuvrageConsumed={()=>setBiblioOuvrageToOpen(null)} onRetourChiffrage={allerBiblio ? revenirAuChiffrage : null}/> : <AccesRefuse T={T} page="bibliotheque"/>)}
          {p==="biblio-materiaux"   && (canAccess(role,"biblio-materiaux")   ? <PageBibliothequeMateriaux T={T} branch={branch}/> : <AccesRefuse T={T} page="biblio-materiaux"/>)}
          {p==="info-client"        && (canAccess(role,"info-client")        ? <PageInfoClient T={T} branch={branch} chantiers={chantiersEspace} setChantiers={setChantiersEspace} saveConfig={saveConfigEspace} profil={profil} tauxFG={tauxFG} onModifierMateriaux={canAccess(role,"bibliotheque") ? ouvrirOuvrageBiblio : null} retourBiblio={actif?retourChiffrage:null} onRetourBiblioConsomme={()=>setRetourChiffrage(null)}/> : <AccesRefuse T={T} page="info-client"/>)}
          {p==="etats-financiers"   && (canAccess(role,"etats-financiers")   ? <PageEtatsFinanciers T={T} branch={branch}/> : <AccesRefuse T={T} page="etats-financiers"/>)}
          {p==="suggestions-mat"    && (canAccess(role,"suggestions-mat")    ? <div className="suggestions-mat-defil" style={{flex:1,display:"flex",minWidth:0,minHeight:0}}><PageSuggestionsMateriaux T={T} branch={branch}/></div> : <AccesRefuse T={T} page="suggestions-mat"/>)}
          {p==="guide-ouvrages"     && (canAccess(role,"guide-ouvrages")     ? <PageGuideOuvrages T={T}/> : <AccesRefuse T={T} page="guide-ouvrages"/>)}
          {p===PAGE_PARC            && (canAccess(role,PAGE_PARC)            ? <PageParcEquipements T={T} profil={profil} chantiers={chantiersExploitation} pageAutorisee={(id)=>canAccess(role,id)} onOuvrirPage={(cible)=>{ if (canAccess(role,cible)) setPage(cible); }}/> : <AccesRefuse T={T} page={PAGE_PARC}/>)}
          {p===PAGE_INTERVENTIONS   && (canAccess(role,PAGE_INTERVENTIONS)   ? <PageInterventions T={T} profil={profil} chantiers={chantiersExploitation}/> : <AccesRefuse T={T} page={PAGE_INTERVENTIONS}/>)}
          {p===PAGE_HABILITATIONS   && (canAccess(role,PAGE_HABILITATIONS)   ? <PageHabilitations T={T} profil={profil}/> : <AccesRefuse T={T} page={PAGE_HABILITATIONS}/>)}
          {p===PAGE_COFFRE          && (canAccess(role,PAGE_COFFRE)          ? <PageCoffreAdministratif T={T} profil={profil}/> : <AccesRefuse T={T} page={PAGE_COFFRE}/>)}
          {p===PAGE_STOCK_FLUIDES   && (canAccess(role,PAGE_STOCK_FLUIDES)   ? <PageStockFluides T={T} profil={profil} chantiers={chantiersExploitation}/> : <AccesRefuse T={T} page={PAGE_STOCK_FLUIDES}/>)}
          {p===PAGE_CONTRATS        && (canAccess(role,PAGE_CONTRATS)        ? <PageContratsEntretien T={T} profil={profil} chantiers={chantiersExploitation}/> : <AccesRefuse T={T} page={PAGE_CONTRATS}/>)}
          {p==="journal-maj"        && (canAccess(role,"journal-maj")        ? <PageJournalMaj T={T} branch={branch} onOuvrirPage={(id)=>setPage(pageDestination(id,(p)=>canAccess(role,p)))} peutOuvrir={(id)=>canAccess(role,id)}/> : <AccesRefuse T={T} page="journal-maj"/>)}
          {p==="admin"              && (canAccess(role,"admin")              ? <PageAdmin ouvriers={ouvriers} setOuvriers={setOuvriers} ouvrierEmails={ouvrierEmails} setOuvrierEmails={setOuvrierEmails} tauxHoraires={tauxHoraires} setTauxHoraires={setTauxHoraires} tauxMOPrev={tauxMOPrev} setTauxMOPrev={setTauxMOPrev} tauxFG={tauxFG} setTauxFG={setTauxFG} chantiers={chantiersEspace} setChantiers={setChantiersEspace} saveConfig={saveConfigEspace} theme={theme} setTheme={setTheme} T={T} profil={profil} branch={branch}/> : <AccesRefuse T={T} page="admin"/>)}
              </div>
            );
          })}
          </Suspense>
        </div>
      </div>
      <BottomNav page={page} setPage={setPage} T={T} role={role} rolePages={rolePages} profil={profil} branch={espaceEnergie?BRANCHE_ENERGIE:"renovation"}/>
      {profilOuvert&&role!=="ouvrier"&&<PanneauProfil profil={profil} role={role} rolePages={rolePages} T={T} onClose={()=>setProfilOuvert(false)}/>}
      {boiteOuverte&&role!=="ouvrier"&&<PanneauBoite boite={boite} T={T} onClose={()=>setBoiteOuverte(false)} onNaviguer={naviguerVersLien}/>}
      {/* Barre todo persistante : visible sur toutes les pages, chaque
          utilisateur n'y voit que les tâches qui lui sont assignées. */}
      <BulleTodo T={T} profil={profil} branch="renovation"
        onOuvrirPageTodo={canAccess(role,"notes-todo") ? () => setPage("notes-todo") : null}/>
    </div>
  );
}

// ─── ROUTEUR RACINE ───────────────────────────────────────────────────────────
export default function App() {
  // authState : "loading" | "login" | "creer-mdp" | "portail" | "renovation" | "invest" | "plan" | "energie" | "ouvrier" | "externe-erreur"
  const [authState, setAuthState] = useState("loading");
  const [user, setUser]           = useState(null);
  const [profil, setProfil]       = useState(null);

  // Destination après authentification, selon le profil.
  // Un ouvrier va toujours sur son espace dédié (court-circuite branches/portail).
  const destForProfil = (p) => {
    if (p?.role === "ouvrier") return "ouvrier";
    // Décision « Toujours le portail » (10/12/2026) : un collaborateur du bureau
    // a au moins Rénovation et Profero Plan (ajoutée d'après le rôle), donc
    // plusieurs espaces → le portail s'affiche à la connexion.
    const branches = branchesEffectives(p);
    return branches.length === 1 ? branches[0] : "portail";
  };

  // Compte externe (jeton « client_invest ») : sous-traitant → /espace-sous-traitant,
  // client Invest → /espace-client. Réponse impossible : écran d'erreur, jamais
  // le bureau. Rend true si le compte ne doit PAS continuer vers le bureau.
  const allerVersEspaceExterne = async (session) => {
    const externe = await destinationExterne(session);
    if (!externe) return false;
    if (externe === DESTINATION_INDETERMINEE) { setUser(null); setProfil(null); setAuthState("externe-erreur"); return true; }
    window.location.replace(externe);
    return true;
  };

  // Mode de l'écran de mot de passe : "invite" | "recovery".
  const [modeMdp, setModeMdp] = useState("invite");

  // Propose l'écran de mot de passe si — et seulement si — la session est celle
  // délivrée par un lien d'invitation ou de réinitialisation (src/authLien.mjs).
  // Le type de lien dans l'URL ne suffit jamais.
  const ouvrirSiLienAuth = (session, evenement = null) => {
    const mode = modeMotDePasse(lienAuthInitial(), session, evenement);
    if (!mode) return false;
    setUser(session.user); setProfil(null);
    setModeMdp(mode);
    setAuthState("creer-mdp");
    return true;
  };

  useEffect(() => {
    // Liens d'invitation / de réinitialisation. supabase-js peut prévenir par
    // SIGNED_IN, PASSWORD_RECOVERY ou INITIAL_SESSION selon le moment où cet
    // écouteur s'enregistre : les trois passent par la même décision.
    // Les connexions normales restent gérées par checkSession / handleLogin.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Session retirée par Supabase (renouvellement refusé : compte désactivé,
      // session révoquée) : retour à l'écran de connexion, sans rien garder.
      if (event === "SIGNED_OUT") {
        setUser(null); setProfil(null); setAuthState("login");
        return;
      }
      if (!session?.user) return;
      if (event === "SIGNED_IN" || event === "PASSWORD_RECOVERY" || event === "INITIAL_SESSION") {
        ouvrirSiLienAuth(session, event);
      }
    });

    // Vérifie la session existante au chargement. getSession() attend que
    // supabase-js ait traité le lien éventuel : la décision est donc prise sur
    // la session réelle, qu'il s'agisse de celle du lien ou d'une session
    // antérieure (lien expiré : supabase-js conserve la session existante, et
    // la comparaison de jeton empêche de l'exposer à l'écran de mot de passe).
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (ouvrirSiLienAuth(session)) return;
      if (session?.user) {
        // Compte externe : son espace, jamais un écran collaborateur (même par URL).
        if (await allerVersEspaceExterne(session)) return;
        const { data: p } = await supabase
          .from("utilisateurs").select("*").eq("email", session.user.email).single();
        if (p && p.actif) {
          const prof = { ...p, branches: normalizeBranches(p.branches) };
          setUser(session.user); setProfil(prof);
          setAuthState(destForProfil(prof));
        } else {
          await supabase.auth.signOut(); setAuthState("login");
        }
      } else {
        setAuthState("login");
      }
    };

    checkSession();
    return () => subscription.unsubscribe();
  }, []);

  const handleLogin = (u, p) => {
    reinitialiserPageDArrivee();   // nouvelle connexion = nouvelle ouverture
    setUser(u); setProfil(p);
    setAuthState(destForProfil(p));
  };

  const handleLogout = async () => {
    consommerLienAuth();
    await supabase.auth.signOut();
    setUser(null); setProfil(null); setAuthState("login");
  };

  // Après avoir créé son mot de passe, charge le profil de la session ACTIVE
  // et redirige. Sans profil actif : déconnexion, pour ne laisser aucune
  // session orpheline ouverte.
  const handleMotDePasseCree = async () => {
    consommerLienAuth();
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      if (await allerVersEspaceExterne(session)) return;
      const { data: p } = await supabase
        .from("utilisateurs").select("*").eq("email", session.user.email).single();
      if (p && p.actif) {
        const prof = { ...p, branches: normalizeBranches(p.branches) };
        setUser(session.user); setProfil(prof);
        setAuthState(destForProfil(prof));
      } else {
        await supabase.auth.signOut();
        setUser(null); setProfil(null); setAuthState("login");
      }
    } else {
      setAuthState("login");
    }
  };

  // Seulement un espace ouvert au profil (une carte grisée ne mène nulle part).
  const handleSelectBranche = (b) => { if (branchesEffectives(profil).includes(b)) setAuthState(b); };
  const handleRetourPortail  = () => setAuthState("portail");
  // Fiche d'un bien Invest → « Étudier la découpe dans Profero Plan » (projet
  // visite-terrain-plan-decoupe, tâche 5) : ouvre l'espace Profero Plan si le
  // rôle y donne droit ; la page lit le bien demandé dans sessionStorage.
  useEffect(() => {
    const ouvrir = () => { if (aAccesProferoPlan(profil)) setAuthState(BRANCHE_PLAN); };
    window.addEventListener(EVT_OUVRIR_PLAN_BIEN, ouvrir);
    return () => window.removeEventListener(EVT_OUVRIR_PLAN_BIEN, ouvrir);
  }, [profil]);

  // Page rapport mobile : tolère plusieurs formats d'URL pour survivre aux
  // parseurs d'URL parfois capricieux (apps mobiles, Google Calendar, etc.)
  // qui peuvent tronquer le pathname.
  if (
    window.location.pathname.toLowerCase().startsWith("/rapport") ||
    window.location.hash.toLowerCase().startsWith("#rapport") ||
    window.location.hash.toLowerCase().startsWith("#/rapport") ||
    window.location.search.toLowerCase().includes("rapport")
  ) return <PageRapportMobile />;

  if (authState === "loading") return (
    <div style={{ minHeight:"100vh", background:"#1e2128", display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@400;700;800&display=swap');`}</style>
      <div style={{ textAlign:"center" }}>
        <img src={LOGO_GROUPE_H} alt="Groupe Profero" style={{ height:56, objectFit:"contain", marginBottom:20 }}/>
        <div style={{ fontSize:13, color:"rgba(255,255,255,0.3)", letterSpacing:2 }}>CHARGEMENT…</div>
      </div>
    </div>
  );

  // Compte externe dont l'espace n'a pas pu être déterminé (réseau) : aucun écran
  // collaborateur, seulement réessayer ou se déconnecter.
  if (authState === "externe-erreur") return (
    <div style={{ minHeight:"100vh", background:FOND_MARQUE, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif", padding:"20px" }}>
      <style>{CSS_BASE}</style>
      <div style={{ width:"100%", maxWidth:420, background:"#0c1f3a", border:"1px solid rgba(214,168,76,0.22)", borderRadius:16, padding:"28px 24px", color:"#fff" }}>
        <div style={{ fontSize:20, fontWeight:800, marginBottom:10 }}>Accès momentanément impossible</div>
        <div style={{ fontSize:15, color:"rgba(255,255,255,0.7)", lineHeight:1.5, marginBottom:20 }}>
          Votre espace n'a pas pu être ouvert. Vérifiez votre connexion internet, puis réessayez.
        </div>
        <button className="login-btn" onClick={() => window.location.reload()}>Réessayer</button>
        <button onClick={handleLogout} style={{ marginTop:14, width:"100%", background:"none", border:"none", color:"rgba(255,255,255,0.5)", fontSize:14, cursor:"pointer", fontFamily:"inherit", textDecoration:"underline" }}>Se déconnecter</button>
      </div>
    </div>
  );

  if (authState === "creer-mdp") return <PageCreerMotDePasse mode={modeMdp} user={user} onDone={handleMotDePasseCree} onAnnuler={handleLogout} />;
  if (authState === "login")     return <PageLogin onLogin={handleLogin}/>;
  if (authState === "portail")   return <PagePortail user={user} profil={profil} onSelectBranche={handleSelectBranche} onLogout={handleLogout}/>;

  if (authState === "renovation") return (
    <ErrorBoundary>
      <MainApp user={user} profil={profil} onLogout={handleLogout} onRetourPortail={handleRetourPortail}/>
    </ErrorBoundary>
  );

  // Invest était la seule branche SANS ErrorBoundary : toute erreur de rendu y
  // donnait un écran blanc muet, impossible à diagnostiquer depuis un téléphone.
  if (authState === "invest") return (
    <ErrorBoundary titre="Profero Invest n'a pas pu s'ouvrir">
      <Suspense fallback={<PageLoader/>}>
        <PageInvest profil={profil} onRetourPortail={handleRetourPortail} onLogout={handleLogout} />
      </Suspense>
    </ErrorBoundary>
  );

  // Espace Profero Énergie (projet profero-energie, tâche 2) : admin et
  // conducteur depuis le 17/12/2026 (aAccesProferoEnergie). Pour l'instant, la coquille de Rénovation avec le
  // logo et la couleur d'Énergie, et un bandeau « en construction ». Rôle non
  // autorisé → portail.
  if (authState === BRANCHE_ENERGIE) return aAccesProferoEnergie(profil) ? (
    <ErrorBoundary titre="Profero Énergie n'a pas pu s'ouvrir">
      <MainApp user={user} profil={profil} onLogout={handleLogout} onRetourPortail={handleRetourPortail} espace={BRANCHE_ENERGIE}/>
    </ErrorBoundary>
  ) : <PagePortail user={user} profil={profil} onSelectBranche={handleSelectBranche} onLogout={handleLogout}/>;

  // Espace Profero Plan : même modèle que Profero Invest (coquille propre,
  // ErrorBoundary, chargement à la demande). Rôle non autorisé → portail.
  if (authState === BRANCHE_PLAN) return aAccesProferoPlan(profil) ? (
    <ErrorBoundary titre="Profero Plan n'a pas pu s'ouvrir">
      <Suspense fallback={<PageLoader/>}>
        <EspaceProferoPlan user={user} profil={profil} onRetourPortail={handleRetourPortail} onLogout={handleLogout} />
      </Suspense>
    </ErrorBoundary>
  ) : <PagePortail user={user} profil={profil} onSelectBranche={handleSelectBranche} onLogout={handleLogout}/>;

  if (authState === "ouvrier") return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader/>}>
        <EspaceOuvrier user={user} profil={profil} onLogout={handleLogout} />
      </Suspense>
    </ErrorBoundary>
  );

  return null;
}
