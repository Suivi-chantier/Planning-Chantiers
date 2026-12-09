// src/Portail/PortailClient.jsx — Espace client Profero Invest (/espace-client) : CHARGEMENT.
//
// Ce fichier gère la session (connexion, lien d'invitation, mot de passe, refus des comptes non clients)
// et charge les données ; l'affichage de l'espace est dans PortailEcran.jsx (composants sans aucun appel
// à la base, réutilisables en lecture seule par l'aperçu « Voir comme le client »).
//
// L'écran ne lit QUE les vues portail_* (jamais une table de base) ; la seule écriture est la saisie du client
// (MonDossier.jsx, MesPieces.jsx), qui passe par des fonctions de la base et arrive en attente de validation. Il ne charge aucun module du bureau : le client ne reçoit pas le
// code de l'application collaborateurs. La protection réelle est en base (vues
// filtrées sur le client de la connexion, règle « collaborateurs seulement » sur
// les tables, lien signé de 60 s pour les documents) ; cet écran ne fait que l'afficher.
//
// Une erreur de chargement n'est JAMAIS présentée comme « rien à afficher ».
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { useMonDossier } from "./MonDossier";
import { useMesPieces } from "./MesPieces";
import EcranPortail, { C, Carte, Erreur, Info, CadrePortail as Cadre } from "./PortailEcran";
import {
  POPULATION_CLIENT, populationDuJeton, etatSection, lireLienInvitation, validerMotDePasse,
} from "./portailVue";

const aujourdhui = () => new Date().toISOString().slice(0, 10);

function Connexion({ onConnecte }) {
  const [email, setEmail] = useState("");
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async (ev) => {
    ev.preventDefault();
    if (!email.trim() || !mdp) { setErreur("Renseignez votre adresse e-mail et votre mot de passe."); return; }
    setEnvoi(true); setErreur("");
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: mdp });
    setEnvoi(false);
    if (error) {
      setErreur(/Accès Profero refusé/.test(error.message || "")
        ? "Votre accès n'est pas (ou plus) autorisé. Contactez votre conseiller Profero."
        : "Adresse e-mail ou mot de passe incorrect.");
      return;
    }
    onConnecte(data.session);
  };
  return (
    <main className="pc-main" style={{ maxWidth: 440 }}>
      <form className="pc-carte" onSubmit={valider} noValidate>
        <h1 style={{ margin: "0 0 4px", fontSize: 24 }}>Connexion</h1>
        <p style={{ margin: "0 0 16px", color: C.doux, fontSize: 14 }}>Suivez l'avancement de votre accompagnement.</p>
        <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }} htmlFor="pc-email">Adresse e-mail</label>
        <input id="pc-email" className="pc-input" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label style={{ display: "block", fontSize: 13, fontWeight: 700, margin: "14px 0 6px" }} htmlFor="pc-mdp">Mot de passe</label>
        <input id="pc-mdp" className="pc-input" type="password" autoComplete="current-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
        {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
        <button className="pc-btn pc-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 16 }}>{envoi ? "Connexion…" : "Se connecter"}</button>
        <p style={{ margin: "14px 0 0", color: C.doux, fontSize: 13 }}>Mot de passe oublié ou problème d'accès ? Contactez votre conseiller Profero : il vous enverra un nouveau lien.</p>
      </form>
    </main>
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
    if (error) { setEnvoi(false); setErreur("Votre mot de passe n'a pas pu être enregistré. Réessayez ou demandez un nouveau lien à votre conseiller."); return; }
    const { data } = await supabase.auth.getSession();
    onTermine(data.session);
  };
  return (
    <main className="pc-main" style={{ maxWidth: 440 }}>
      <form className="pc-carte" onSubmit={valider} noValidate>
        <h1 style={{ margin: "0 0 4px", fontSize: 24 }}>Choisissez votre mot de passe</h1>
        <p style={{ margin: "0 0 16px", color: C.doux, fontSize: 14 }}>Il vous servira à vous reconnecter à votre espace client.</p>
        <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }} htmlFor="pc-nmdp">Nouveau mot de passe (8 caractères minimum)</label>
        <input id="pc-nmdp" className="pc-input" type="password" autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
        <label style={{ display: "block", fontSize: 13, fontWeight: 700, margin: "14px 0 6px" }} htmlFor="pc-cmdp">Confirmez le mot de passe</label>
        <input id="pc-cmdp" className="pc-input" type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} />
        {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
        <button className="pc-btn pc-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 16 }}>{envoi ? "Enregistrement…" : "Enregistrer et accéder à mon espace"}</button>
      </form>
    </main>
  );
}

/** Ouvre un document partagé par un lien signé (fonction portail-document-url). Rend true si le document s'ouvre. */
async function telechargerDocument(doc) {
  const fenetre = window.open("", "_blank"); // ouverte tout de suite : évite le blocage des fenêtres
  const { data, error } = await supabase.functions.invoke("portail-document-url", { body: { documentId: doc.id } });
  if (error || !data?.ok || !data.url) { fenetre?.close(); return false; }
  if (fenetre) { fenetre.opener = null; fenetre.location.href = data.url; } else { window.location.href = data.url; }
  return true;
}

/** Charge l'espace du client connecté et le passe à l'écran d'affichage (EcranPortail). */
function Espace({ onDeconnexion }) {
  const [espace, setEspace] = useState(null);
  const charger = useCallback(async () => {
    const lire = (v, colonnes) => supabase.from(v).select(colonnes);
    const [cl, dos, et, ta, dc, ev] = await Promise.all([
      lire("portail_client", "prenom,nom,telephone"),
      lire("portail_dossier", "id,reference,libelle,statut,date_ouverture,lettre_mission_statut,lettre_mission_signee_le"),
      lire("portail_etapes", "id,dossier_id,etape,statut,date_debut,date_fin"),
      lire("portail_taches", "id,dossier_id,step_label,action_title,status,due_date,completed_at"),
      lire("portail_documents", "id,dossier_id,libelle,partage_le").order("partage_le", { ascending: false }),
      lire("portail_evenements", "id,dossier_id,type,resume,survenu_le").order("survenu_le", { ascending: false }).limit(10),
    ]);
    setEspace({ client: cl.data?.[0] ?? null, dossiers: etatSection(dos), etapes: etatSection(et), taches: etatSection(ta), documents: etatSection(dc), evenements: etatSection(ev) });
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const { infos, actions: actionsInfos } = useMonDossier();
  const { pieces, actions: actionsPieces } = useMesPieces();
  const actions = useMemo(() => ({ ...actionsInfos, ...actionsPieces, telecharger: telechargerDocument, deconnexion: onDeconnexion }),
    [actionsInfos, actionsPieces, onDeconnexion]);

  return (
    <EcranPortail espace={espace} infos={{ ...infos, telephone: espace?.client?.telephone || "" }} pieces={pieces}
      aujourdhui={aujourdhui()} lectureSeule={false} actions={actions} />
  );
}

export default function PortailClient() {
  const [phase, setPhase] = useState("chargement"); // chargement | connexion | refuse | espace | motdepasse | lieninvalide
  useEffect(() => { document.title = "Espace client · Profero Invest"; }, []);
  // Le lien est lu UNE fois (état initial) et validé UNE fois (le jeton est à usage unique,
  // même si React rejoue l'effet en développement).
  const [lienInitial] = useState(() => lireLienInvitation(window.location.search));
  const lienTraite = useRef(false);

  const decider = useCallback((session) => {
    if (!session) { setPhase("connexion"); return; }
    setPhase(populationDuJeton(session.access_token) === POPULATION_CLIENT ? "espace" : "refuse");
  }, []);

  useEffect(() => {
    // Lien reçu par courriel (?token_hash=…&type=invite|recovery) : retiré de l'adresse AVANT
    // toute vérification (à usage unique, jamais gardé dans l'historique du navigateur), puis
    // validé par Supabase. Le hook d'accès refuse tout compte qui n'est pas un client lié.
    if (lienInitial) {
      if (!lienTraite.current) {
        lienTraite.current = true;
        window.history.replaceState({}, "", window.location.pathname);
        supabase.auth.verifyOtp({ token_hash: lienInitial.tokenHash, type: lienInitial.type }).then(({ data, error }) => {
          if (error || !data?.session) { setPhase("lieninvalide"); return; }
          setPhase(populationDuJeton(data.session.access_token) === POPULATION_CLIENT ? "motdepasse" : "refuse");
        });
      }
    } else {
      supabase.auth.getSession().then(({ data }) => decider(data.session));
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") setPhase("connexion"); });
    return () => subscription.unsubscribe();
  }, [decider, lienInitial]);

  const deconnexion = useCallback(async () => { await supabase.auth.signOut(); setPhase("connexion"); }, []);

  if (phase === "chargement") return <Cadre><main className="pc-main"><Info>Chargement…</Info></main></Cadre>;
  if (phase === "connexion") return <Cadre><Connexion onConnecte={decider} /></Cadre>;
  if (phase === "motdepasse") return <Cadre><ChoixMotDePasse onTermine={decider} /></Cadre>;
  if (phase === "lieninvalide") {
    return (
      <Cadre>
        <main className="pc-main" style={{ maxWidth: 520 }}>
          <Carte titre="Lien non valide">
            <p style={{ margin: "0 0 14px" }}>Ce lien n'est plus valide : il a peut-être déjà été utilisé ou a expiré. Contactez votre conseiller Profero, qui vous enverra un nouveau lien.</p>
            <button className="pc-btn pc-btn-or" onClick={() => setPhase("connexion")}>Aller à la connexion</button>
          </Carte>
        </main>
      </Cadre>
    );
  }
  if (phase === "refuse") {
    return (
      <Cadre>
        <main className="pc-main" style={{ maxWidth: 520 }}>
          <Carte titre="Accès non autorisé">
            <p style={{ margin: "0 0 14px" }}>Cet espace est réservé aux clients de Profero Invest. Vous êtes connecté avec un autre type de compte.</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a className="pc-btn pc-btn-or" href="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Retour à l'application Profero</a>
            </div>
          </Carte>
        </main>
      </Cadre>
    );
  }
  return <Espace onDeconnexion={deconnexion} />;
}
