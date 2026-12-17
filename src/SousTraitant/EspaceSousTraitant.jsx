// src/SousTraitant/EspaceSousTraitant.jsx — espace sous-traitant (/espace-sous-traitant) : CHARGEMENT.
// (projet « Chantiers sous-traités », tâche 12 ; docs/projets/chantiers-sous-traites.md, étape 9)
//
// Ce fichier gère la session (connexion par e-mail ou identifiant, lien reçu par e-mail, choix
// du mot de passe) et appelle les SEULES fonctions de la base ouvertes au sous-traitant :
// sous_traitant_moi, sous_traitant_mes_chantiers, sous_traitant_chantier, sous_traitant_plan,
// sous_traitant_saisir_avancement — et, pour les envois (tâche 13, EnvoisSousTraitant.jsx),
// sous_traitant_mes_envois, sous_traitant_envoyer_compte_rendu et la fonction serveur
// sous-traitant-depot ; pour le contrat de sous-traitance (tâche 4 de espace-sous-traitant-suite,
// ContratSousTraitant.jsx), sous_traitant_contrat_chantier et la même fonction serveur (action
// « contrat_url »). Il ne lit aucune table (la base les lui refuse toutes) et ne
// charge aucun écran du bureau. L'affichage est dans EspaceSousTraitantEcran.jsx, le cadre (héro
// Rénovation avec le logo du groupe Profero, 17/12/2026) dans CadreSousTraitant.jsx ; la mise en
// forme et le contrôle « aucun prix » dans espaceSousTraitantVue.mjs.
//
// Qui entre : un jeton « client_invest » auquel sous_traitant_moi() répond. Un collaborateur est
// renvoyé vers l'application Profero (jamais déconnecté d'office) ; un client Invest vers
// /espace-client. La protection réelle est en base ; cet écran ne fait que l'afficher.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { loginEmailFromIdentifiant } from "../constants";
import PlanViewerOuvrier from "../Renovation/PlanViewerOuvrier";
import { POPULATION_CLIENT, populationDuJeton, validerMotDePasse } from "../Portail/portailVue.mjs";
import {
  CHEMIN_ESPACE_CLIENT, lectureSousTraitantMoi, lireLienConnexion, emailDeConnexion,
  listeChantiers, ficheChantier, resultatSaisie,
} from "./espaceSousTraitantVue.mjs";
import { Info, Erreur, ListeChantiers, FicheChantier } from "./EspaceSousTraitantEcran";
import { Cadre } from "./CadreSousTraitant";
import EnvoisSousTraitant from "./EnvoisSousTraitant";
import { lireEnvois, envoyerFichier, envoyerCompteRendu } from "./envoisSousTraitantDonnees";
import ContratSousTraitant from "./ContratSousTraitant";
import { lireContrat, adresseContrat } from "./contratSousTraitantDonnees";

/** Envois (tâche 13) : photos et compte rendu, factures, documents — fonctions de la base et fonction serveur. */
const ACTIONS_ENVOIS = Object.freeze({ lireEnvois, envoyerFichier, envoyerCompteRendu });

/** Contrat de sous-traitance : fonction de la base (déposé ou non) et fonction serveur (adresse signée). */
const ACTIONS_CONTRAT = Object.freeze({ lireContrat, adresseContrat });

/** Lecture d'un plan pour la visionneuse (même forme de réponse que l'espace ouvrier). */
const chargerPlanSousTraitant = (planId) => supabase.rpc("sous_traitant_plan", { p_plan_id: planId });

/** Chantier ouvert, lu dans l'adresse (#chantier/<id>) : le bouton « retour » du téléphone revient à la liste. */
const chantierDeLAdresse = () => {
  const m = /^#chantier\/(.+)$/.exec(window.location.hash || "");
  try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; }
};

function Connexion({ onConnecte }) {
  const [saisie, setSaisie] = useState("");
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async (ev) => {
    ev.preventDefault();
    const email = emailDeConnexion(saisie, loginEmailFromIdentifiant);
    if (!email || !mdp) { setErreur("Renseignez votre e-mail (ou identifiant) et votre mot de passe."); return; }
    setEnvoi(true); setErreur("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: mdp });
    setEnvoi(false);
    if (error) {
      setErreur(/Accès Profero refusé/.test(error.message || "")
        ? "Votre accès n'est pas ou plus ouvert. Contactez Profero."
        : "L'e-mail, l'identifiant ou le mot de passe ne correspond pas. Vérifiez votre saisie et réessayez.");
      return;
    }
    onConnecte(data.session);
  };
  return (
    <form className="st-carte" onSubmit={valider} noValidate>
      <h2 className="st-h2">Connexion</h2>
      <label className="st-libelle" htmlFor="st-email">E-mail ou identifiant</label>
      <input id="st-email" className="st-input" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={saisie} onChange={(e) => setSaisie(e.target.value)} />
      <label className="st-libelle" style={{ marginTop: 14 }} htmlFor="st-mdp">Mot de passe</label>
      <input id="st-mdp" className="st-input" type="password" autoComplete="current-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
      {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
      <button className="st-btn st-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 18 }}>{envoi ? "Connexion…" : "Se connecter"}</button>
      <p className="st-meta" style={{ marginTop: 14 }}>Mot de passe oublié ? Demandez à Profero de vous envoyer un nouveau lien de connexion.</p>
    </form>
  );
}

function ChoixMotDePasse({ onTermine }) {
  const [mdp, setMdp] = useState("");
  const [conf, setConf] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async (ev) => {
    ev.preventDefault();
    const probleme = validerMotDePasse(mdp, conf);
    if (probleme) { setErreur(probleme); return; }
    setEnvoi(true); setErreur("");
    const { error } = await supabase.auth.updateUser({ password: mdp });
    if (error) { setEnvoi(false); setErreur("Votre mot de passe n'a pas pu être enregistré. Réessayez ou demandez un nouveau lien à Profero."); return; }
    const { data } = await supabase.auth.getSession();
    onTermine(data.session);
  };
  return (
    <form className="st-carte" onSubmit={valider} noValidate>
      <h2 className="st-h2">Choisissez votre mot de passe</h2>
      <p className="st-meta" style={{ marginBottom: 12 }}>Il vous servira à revenir dans votre espace.</p>
      <label className="st-libelle" htmlFor="st-nmdp">Nouveau mot de passe (8 caractères minimum)</label>
      <input id="st-nmdp" className="st-input" type="password" autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
      <label className="st-libelle" style={{ marginTop: 14 }} htmlFor="st-cmdp">Confirmez le mot de passe</label>
      <input id="st-cmdp" className="st-input" type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} />
      {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
      <button className="st-btn st-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 18 }}>{envoi ? "Enregistrement…" : "Enregistrer et accéder à mes chantiers"}</button>
    </form>
  );
}

/** Espace du sous-traitant connecté : liste de ses chantiers, fiche, saisie de l'avancement. */
function Espace({ moi, onDeconnexion }) {
  const [liste, setListe] = useState(null);
  const [chantierId, setChantierId] = useState(chantierDeLAdresse);
  const [fiche, setFiche] = useState(null);
  const [plan, setPlan] = useState(null);

  const chargerListe = useCallback(async () => {
    setListe(null);
    let r; try { r = await supabase.rpc("sous_traitant_mes_chantiers"); } catch { r = null; }
    setListe(listeChantiers(r));
  }, []);
  const chargerFiche = useCallback(async (id) => {
    let r; try { r = await supabase.rpc("sous_traitant_chantier", { p_chantier_id: id }); } catch { r = null; }
    return ficheChantier(r);
  }, []);

  useEffect(() => { chargerListe(); }, [chargerListe]);
  useEffect(() => {
    const suivre = () => setChantierId(chantierDeLAdresse());
    window.addEventListener("hashchange", suivre);
    return () => window.removeEventListener("hashchange", suivre);
  }, []);
  useEffect(() => {
    let annule = false;
    setFiche(null);
    if (chantierId) chargerFiche(chantierId).then((f) => { if (!annule) setFiche(f); });
    return () => { annule = true; };
  }, [chantierId, chargerFiche]);

  const actions = useMemo(() => ({
    ouvrirChantier: (id) => { window.location.hash = `chantier/${encodeURIComponent(id)}`; window.scrollTo(0, 0); },
    retour: () => { if (window.history.length > 1 && chantierDeLAdresse()) window.history.back(); else window.location.hash = ""; },
    recharger: () => { if (chantierId) { setFiche(null); chargerFiche(chantierId).then(setFiche); } else chargerListe(); },
    ouvrirPlan: (p) => setPlan(p),
    // Saisie : la base contrôle tout (chantier à lui, ouvrage existant, % borné) et répond par un code.
    // Après un enregistrement, la fiche est relue : l'écran montre ce que la base a retenu.
    saisirAvancement: async (idChantier, idOuvrage, pct) => {
      let r; try { r = await supabase.rpc("sous_traitant_saisir_avancement", { p_chantier_id: idChantier, p_ouvrage_id: idOuvrage, p_pourcentage: pct }); } catch { r = null; }
      const res = resultatSaisie(r);
      if (res.ok) chargerFiche(idChantier).then((f) => { if (f.etat === "ok") setFiche(f); });
      return res;
    },
    deconnexion: onDeconnexion,
  }), [chantierId, chargerFiche, chargerListe, onDeconnexion]);

  const titre = chantierId ? (fiche?.etat === "ok" ? fiche.fiche.nom : "Chantier") : "Mes chantiers";
  const surtitre = moi?.entreprise ? `Profero Rénovation · ${moi.entreprise}` : "Profero Rénovation";

  return (
    <>
      <Cadre titre={titre} surtitre={surtitre} onRetour={chantierId ? actions.retour : null} onQuitter={onDeconnexion}
        sousTitre={!chantierId && moi?.nom ? `Bonjour ${moi.nom}` : null}>
        {chantierId ? <FicheChantier fiche={fiche} actions={actions} /> : <ListeChantiers liste={liste} actions={actions} />}
        {/* Envois (tâche 13) : chargés à part, une erreur ou une base pas encore à jour n'empêchent jamais la lecture de la fiche. */}
        {/* Contrat (tâche 4 de espace-sous-traitant-suite) : chargé à part, base pas à jour = « bientôt disponible ». */}
        {chantierId && fiche?.etat === "ok" && <ContratSousTraitant key={`contrat-${fiche.fiche.id}`} chantierId={fiche.fiche.id} actions={ACTIONS_CONTRAT} />}
        {chantierId && fiche?.etat === "ok" && <EnvoisSousTraitant key={fiche.fiche.id} fiche={fiche.fiche} actions={ACTIONS_ENVOIS} />}
      </Cadre>
      {plan && (
        <PlanViewerOuvrier planId={plan.id} name={plan.nom} onClose={() => setPlan(null)}
          chargerPlan={chargerPlanSousTraitant} texteErreur="Impossible d'ouvrir ce plan pour le moment. Réessayez plus tard." />
      )}
    </>
  );
}

export default function EspaceSousTraitant() {
  // chargement | connexion | motdepasse | lieninvalide | refuse | erreur | espace
  const [phase, setPhase] = useState("chargement");
  const [moi, setMoi] = useState(null);
  useEffect(() => { document.title = "Espace sous-traitant · Profero"; }, []);
  const [lienInitial] = useState(() => lireLienConnexion(window.location.search));
  const lienTraite = useRef(false);

  // Décision sur la session réelle : collaborateur → refus (renvoi vers l'application),
  // client Invest → /espace-client, sous-traitant → son espace, réponse impossible → erreur.
  const decider = useCallback(async (session, apres = "espace") => {
    if (!session) { setPhase("connexion"); return; }
    if (populationDuJeton(session.access_token) !== POPULATION_CLIENT) { setPhase("refuse"); return; }
    let r; try { r = await supabase.rpc("sous_traitant_moi"); } catch { r = null; }
    const lecture = lectureSousTraitantMoi(r);
    if (lecture.statut === "non") { window.location.replace(CHEMIN_ESPACE_CLIENT); return; }
    if (lecture.statut !== "oui") { setPhase("erreur"); return; }
    setMoi(lecture.moi);
    setPhase(apres);
  }, []);

  useEffect(() => {
    // Lien reçu par e-mail (?token_hash=…&type=…) : retiré de l'adresse AVANT toute vérification
    // (à usage unique), puis validé par Supabase. Le hook d'accès refuse tout compte non autorisé.
    if (lienInitial) {
      if (!lienTraite.current) {
        lienTraite.current = true;
        window.history.replaceState({}, "", window.location.pathname);
        supabase.auth.verifyOtp({ token_hash: lienInitial.tokenHash, type: lienInitial.type }).then(({ data, error }) => {
          if (error || !data?.session) { setPhase("lieninvalide"); return; }
          decider(data.session, lienInitial.choisirMotDePasse ? "motdepasse" : "espace");
        });
      }
    } else {
      supabase.auth.getSession().then(({ data }) => decider(data.session));
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") setPhase("connexion"); });
    return () => subscription.unsubscribe();
  }, [decider, lienInitial]);

  const deconnexion = useCallback(async () => { await supabase.auth.signOut(); setPhase("connexion"); }, []);

  if (phase === "chargement") return <Cadre><div className="st-carte"><Info>Chargement de votre espace…</Info></div></Cadre>;
  if (phase === "connexion") return <Cadre titre="Bienvenue"><Connexion onConnecte={(s) => decider(s)} /></Cadre>;
  if (phase === "motdepasse") return <Cadre titre="Bienvenue"><ChoixMotDePasse onTermine={(s) => decider(s)} /></Cadre>;
  if (phase === "lieninvalide") {
    return (
      <Cadre titre="Lien expiré">
        <div className="st-carte">
          <p className="st-texte" style={{ marginBottom: 14 }}>Ce lien a déjà servi ou il a expiré. Demandez-en un nouveau à Profero, ou connectez-vous si vous avez déjà un mot de passe.</p>
          <button type="button" className="st-btn st-btn-or" style={{ width: "100%" }} onClick={() => setPhase("connexion")}>Aller à la connexion</button>
        </div>
      </Cadre>
    );
  }
  if (phase === "refuse") {
    return (
      <Cadre titre="Espace réservé">
        <div className="st-carte">
          <p className="st-texte" style={{ marginBottom: 14 }}>Cet espace est réservé aux sous-traitants de Profero. Vous êtes connecté avec un autre type de compte.</p>
          <a className="st-btn st-btn-or" href="/" style={{ display: "flex", width: "100%" }}>Retour à l'application Profero</a>
        </div>
      </Cadre>
    );
  }
  if (phase === "erreur") {
    return (
      <Cadre>
        <div className="st-carte">
          <Erreur>Votre espace n'a pas pu être ouvert. Vérifiez votre connexion internet, puis réessayez.</Erreur>
          <button type="button" className="st-btn st-btn-or" style={{ width: "100%", marginTop: 12 }} onClick={() => window.location.reload()}>Réessayer</button>
          <button type="button" className="st-btn st-btn-ligne" style={{ width: "100%", marginTop: 10 }} onClick={deconnexion}>Se déconnecter</button>
        </div>
      </Cadre>
    );
  }
  return <Espace moi={moi} onDeconnexion={deconnexion} />;
}
