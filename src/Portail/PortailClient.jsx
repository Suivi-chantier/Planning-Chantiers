// src/Portail/PortailClient.jsx — Espace client Profero Invest (/espace-client) : CHARGEMENT.
//
// Ce fichier gère la session (connexion, lien d'invitation, mot de passe, refus des comptes non clients)
// et charge les données ; l'affichage de l'espace est dans PortailEcran.jsx (composants sans aucun appel
// à la base, réutilisables en lecture seule par l'aperçu « Voir comme le client »).
//
// L'écran ne lit QUE les vues portail_* (jamais une table de base) ; la seule écriture est la saisie du client
// (MonDossier.jsx, MesPieces.jsx, MesPropositions.jsx, MesMessages.jsx), qui passe par des fonctions de la base et arrive en attente de validation. Il ne charge aucun module du bureau : le client ne reçoit pas le
// code de l'application collaborateurs. La protection réelle est en base (vues
// filtrées sur le client de la connexion, règle « collaborateurs seulement » sur
// les tables, lien signé de 60 s pour les documents) ; cet écran ne fait que l'afficher.
//
// Une erreur de chargement n'est JAMAIS présentée comme « rien à afficher ».
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { useMonDossier } from "./MonDossier";
import { useMesPieces } from "./MesPieces";
import { useReponsesPropositions } from "./MesPropositions";
import { useMesMessages } from "./MesMessages";
import { sectionMessages, aMarquerLus } from "./messagesVue";
import EcranPortail, { Carte, Erreur, Info, CadrePortail as Cadre } from "./PortailEcran";
import { LECTURE_PORTAIL } from "./lecturePortail";
import { lireActualites } from "./lectureActualites";
import { sectionActualites } from "./actualitesVue";
import {
  POPULATION_CLIENT, populationDuJeton, etatSection, lireLienInvitation, validerMotDePasse,
} from "./portailVue";
// Un sous-traitant porte la même étiquette de jeton qu'un client : il est renvoyé vers son espace
// (projet « Chantiers sous-traités », tâche 12). Rien ne change pour un client.
import { destinationExterne } from "../SousTraitant/routageSousTraitant";
import { CHEMIN_ESPACE_SOUS_TRAITANT } from "../SousTraitant/espaceSousTraitantVue.mjs";
// Lancement 4e : contact Profero sur la page de connexion (U3), bouton « Afficher » du mot de passe (C3).
import { AIDE_CONNEXION, libelleVoirMotDePasse, typeChampMotDePasse } from "./connexionVue";
// Lancement 4f : première connexion guidée, mémorisée sur le téléphone seulement (rien en base, aucun e-mail).
import { cleAccueil, etatMemoire, doitAfficherAccueil, appareilDuNavigateur, estPleinEcran, VALEUR_VU } from "./accueilVue";
// Lancement 4h : pastille « Nouveau » ; la date de la visite précédente est mémorisée sur le téléphone seulement.
import { cleVisite, visiteAOuverture } from "./nouveautesVue";
import { lireMemoireVisite, ecrireMemoireVisite } from "./memoireVisite";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
/** Colonnes des étapes avant la tâche 5b (vue sans client_doit_agir). */
const COLONNES_ETAPES_T5 = "id,dossier_id,etape,statut,date_debut,date_fin";
/** Colonnes des propositions avant la tâche 10 (vue sans l'état de la réponse). */
const COLONNES_PROPOSITIONS_T9 = "id,envoye_le,titre,accroche,description,strategie,ville,secteur,adresse,points_forts,indicateurs,financement,logements,risques,mentions,valide_jusquau";

/**
 * Champ mot de passe avec un bouton « Afficher / Masquer » (lancement 4e, C3).
 * Le bouton est de type « button » : il ne valide jamais le formulaire.
 */
function ChampMotDePasse({ id, value, onChange, autoComplete, nomChamp }) {
  const [visible, setVisible] = useState(false);
  const l = libelleVoirMotDePasse(visible, nomChamp);
  return (
    <div className="pc-mdp">
      <input id={id} className="pc-input" type={typeChampMotDePasse(visible)} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        value={value} onChange={onChange} />
      <button type="button" className="pc-mdp-voir" aria-controls={id} aria-label={l.aria} onClick={() => setVisible((v) => !v)}>{l.texte}</button>
    </div>
  );
}

/** Aide de la page de connexion (lancement 4e, U3) : aucun envoi d'e-mail, le client écrit lui-même. */
function AideConnexion() {
  return (
    <div className="pc-aide">
      <p className="pc-aide-titre">{AIDE_CONNEXION.titre}</p>
      <p className="pc-aide-texte">{AIDE_CONNEXION.texte}</p>
      <a className="pc-aide-lien" href={AIDE_CONNEXION.lien}>{AIDE_CONNEXION.email}</a>
    </div>
  );
}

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
        ? "Votre accès à l'espace client n'est pas ou plus ouvert. Votre conseiller Profero peut vous aider."
        : "L'adresse e-mail ou le mot de passe ne correspond pas. Vérifiez votre saisie et réessayez.");
      return;
    }
    onConnecte(data.session);
  };
  return (
    <main className="pc-main" style={{ maxWidth: 460 }}>
      <section className="pc-hero">
        <p className="pc-surtitre">Votre espace client</p>
        <h1 className="pc-titre">Bienvenue</h1>
        <p className="pc-intro">Suivez l'avancement de votre projet, échangez vos documents et retrouvez votre accompagnement Profero Invest, où que vous soyez.</p>
        <div className="pc-filet" />
      </section>
      <form className="pc-carte" onSubmit={valider} noValidate>
        <h2 className="pc-h2">Connexion</h2>
        <label className="pc-libelle" htmlFor="pc-email">Adresse e-mail</label>
        <input id="pc-email" className="pc-input" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="pc-libelle" style={{ marginTop: 16 }} htmlFor="pc-mdp">Mot de passe</label>
        <ChampMotDePasse id="pc-mdp" autoComplete="current-password" nomChamp="le mot de passe" value={mdp} onChange={(e) => setMdp(e.target.value)} />
        {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
        <button className="pc-btn pc-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 20, minHeight: 50 }}>{envoi ? "Connexion…" : "Se connecter"}</button>
        <AideConnexion />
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
    <main className="pc-main" style={{ maxWidth: 460 }}>
      <section className="pc-hero">
        <p className="pc-surtitre">Votre espace client</p>
        <h1 className="pc-titre">Bienvenue chez Profero Invest</h1>
        <p className="pc-intro">Une dernière étape : choisissez votre mot de passe. Il vous servira à revenir dans votre espace quand vous le souhaitez.</p>
        <div className="pc-filet" />
      </section>
      <form className="pc-carte" onSubmit={valider} noValidate>
        <h2 className="pc-h2">Choisissez votre mot de passe</h2>
        <label className="pc-libelle" htmlFor="pc-nmdp">Nouveau mot de passe (8 caractères minimum)</label>
        <ChampMotDePasse id="pc-nmdp" autoComplete="new-password" nomChamp="le nouveau mot de passe" value={mdp} onChange={(e) => setMdp(e.target.value)} />
        <label className="pc-libelle" style={{ marginTop: 16 }} htmlFor="pc-cmdp">Confirmez le mot de passe</label>
        <ChampMotDePasse id="pc-cmdp" autoComplete="new-password" nomChamp="la confirmation du mot de passe" value={conf} onChange={(e) => setConf(e.target.value)} />
        {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
        <button className="pc-btn pc-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 20, minHeight: 50 }}>{envoi ? "Enregistrement…" : "Enregistrer et accéder à mon espace"}</button>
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

// ── Première connexion guidée (lancement 4f) : lecture du téléphone, passée au module pur accueilVue ──
/** Lit la mémoire du téléphone : { ok: true, valeur } ou { ok: false } (stockage refusé par le téléphone, navigation privée stricte). */
function lireMemoireAccueil(cle) {
  if (!cle) return { ok: false };
  try { return { ok: true, valeur: window.localStorage.getItem(cle) }; } catch { return { ok: false }; }
}
/** Écrit « vu » ; un échec est sans conséquence (l'accueil ne se rouvre alors pas tout seul, voir doitAfficherAccueil). */
function ecrireMemoireAccueil(cle) {
  if (!cle) return;
  try { window.localStorage.setItem(cle, VALEUR_VU); } catch { /* stockage indisponible : rien à faire */ }
}
/** Appareil et plein écran, lus dans le navigateur. */
function lireAppareil() {
  const nav = typeof navigator !== "undefined" ? navigator : {};
  let modeAutonome = false;
  try { modeAutonome = ["standalone", "fullscreen"].some((m) => window.matchMedia?.(`(display-mode: ${m})`)?.matches === true); } catch { modeAutonome = false; }
  return { appareil: appareilDuNavigateur({ agent: nav.userAgent, pointsTactiles: nav.maxTouchPoints }), pleinEcran: estPleinEcran({ modeAutonome, standaloneIos: nav.standalone === true }) };
}

/** Charge l'espace du client connecté et le passe à l'écran d'affichage (EcranPortail). */
function Espace({ onDeconnexion, idCompte = null, premiereConnexion = false }) {
  const [espaceCharge, setEspace] = useState(null);
  const charger = useCallback(async () => {
    const lire = (v, colonnes) => supabase.from(v).select(colonnes);
    // Étapes : client_doit_agir = le bureau attend le client sur cette étape (tâche 5b). Si la vue ne la
    // porte pas encore (ancienne version de la base), on relit les colonnes de la tâche 5 : même écran
    // qu'avant, jamais une erreur pour une indication manquante.
    const lireEtapes = async () => {
      const r = await lire("portail_etapes", "id,dossier_id,etape,statut,date_debut,date_fin,client_doit_agir");
      if (!r.error || !/client_doit_agir/.test(`${r.error.message || ""} ${r.error.details || ""} ${r.error.hint || ""}`)) return r;
      return supabase.from("portail_etapes").select(COLONNES_ETAPES_T5);
    };
    // Propositions : état de la réponse (tâche 10 : délai, « Sans réponse », réponse donnée). Si la vue ne le porte pas
    // encore (base pas encore à jour), on relit les colonnes de la tâche 9 : même carte qu'avant, avec « la réponse en
    // ligne arrive bientôt » (reponsePropositionVue.mjs), jamais une erreur ni un état inventé.
    const lirePropositions = async () => {
      const r = await lire("portail_propositions", "id,envoye_le,titre,accroche,description,strategie,ville,secteur,adresse,points_forts,indicateurs,financement,logements,risques,mentions,valide_jusquau,repondre_avant,etat_reponse,reponse,reponse_motif,reponse_texte,repondu_le").order("envoye_le", { ascending: false });
      if (!r.error || !/etat_reponse|repondre_avant|reponse/.test(`${r.error.message || ""} ${r.error.details || ""} ${r.error.hint || ""}`)) return r;
      return supabase.from("portail_propositions").select(COLONNES_PROPOSITIONS_T9).order("envoye_le", { ascending: false });
    };
    const [cl, dos, et, ta, dc, ev, co, re, bi, pr, me] = await Promise.all([
      lire("portail_client", "prenom,nom,telephone"),
      lire("portail_dossier", "id,reference,libelle,statut,date_ouverture,lettre_mission_statut,lettre_mission_signee_le"),
      lireEtapes(),
      lire("portail_taches", "id,dossier_id,step_label,action_title,status,due_date,completed_at"),
      lire("portail_documents", "id,dossier_id,libelle,partage_le").order("partage_le", { ascending: false }),
      lire("portail_evenements", "id,dossier_id,type,resume,survenu_le").order("survenu_le", { ascending: false }).limit(10),
      // Carte « Votre conseiller » : champs publics seulement (jamais l'e-mail, le rôle ni les droits).
      // Vue absente ou illisible : la carte affiche une erreur, jamais « aucun conseiller ».
      lire("portail_conseiller", "nom_complet,photo,telephone,whatsapp,lien_rdv"),
      // Carte « Votre recherche » (lecture seule) : critères présentables seulement (jamais les remarques,
      // l'urgence ni les honoraires). Vue absente (base pas encore à jour) ou illisible : la carte affiche
      // une erreur lisible, jamais « aucun critère », et le reste de l'écran s'affiche normalement.
      lire("portail_recherche", "budget,apport,rendement_vise,zones,strategie,travaux_acceptes"),
      // Carte « Les biens sélectionnés pour vous » : seulement les biens que Profero a choisi de montrer,
      // champs présentables seulement (jamais l'adresse, le vendeur, l'agence, l'annonce ni l'offre).
      // Vue absente (base pas encore à jour) ou illisible : erreur lisible dans la carte, jamais « aucun bien ».
      lire("portail_biens", "id,type_bien,ville,surface,prix,statut,motif_ecart,motif_precision,propose_le"),
      // Carte « Vos propositions d'investissement » (tâche 9) : opportunités validées envoyées par le conseiller,
      // chiffres figés à la validation, champs présentables seulement (jamais d'honoraires, de référence interne,
      // d'agence ni de vendeur ; l'adresse exacte seulement sous mission signée, décidé par la base).
      // Vue absente (base pas encore à jour) ou illisible : erreur lisible dans la carte, jamais « aucune proposition ».
      // Réponse du client (tâche 10) : état calculé par la base à la lecture (etat_reponse), jamais par l'écran.
      lirePropositions(),
      // Mémorandum des propositions (tâche 9b) : lignes figées à l'envoi, contrôlées par la base (jamais d'honoraires,
      // de référence interne ni d'adresse). Vue absente (base pas encore à jour) : « mémorandum non disponible ».
      lire("portail_memorandums", "envoi_id,version_numero,date_version,contenu"),
    ]);
    setEspace({ client: cl.data?.[0] ?? null, dossiers: etatSection(dos), etapes: etatSection(et), taches: etatSection(ta), documents: etatSection(dc), evenements: etatSection(ev),
      conseiller: etatSection(co), recherche: etatSection(re), biens: etatSection(bi), propositions: etatSection(pr), memorandums: me });
  }, []);
  useEffect(() => { charger(); }, [charger]);

  // Carte « Messages » (tâche 12) : fil du client avec son conseiller (vue portail_messages, 200 derniers messages),
  // relu seul après un envoi. Vue absente (base pas encore à jour) : « la messagerie arrive très bientôt », jamais
  // « aucun message » ; lecture impossible : erreur affichée.
  const [messages, setMessages] = useState(undefined);
  const chargerMessages = useCallback(async () => {
    const lire = (v, colonnes) => supabase.from(v).select(colonnes);
    const r = await lire("portail_messages", "id,envoye_le,auteur,auteur_nom,texte,lu_client_le").order("envoye_le", { ascending: false }).order("id", { ascending: false }).limit(200);
    const s = sectionMessages(r);
    setMessages(s);
    return s;
  }, []);
  const actionsMessages = useMesMessages(chargerMessages);
  // À l'ouverture : les messages du conseiller encore non lus sont marqués lus (le badge « Nouveau » reste affiché
  // pendant cette visite). Jamais dans l'aperçu admin, qui ne passe pas par ce fichier.
  const marquage = useRef(false);
  useEffect(() => {
    chargerMessages().then((s) => {
      if (!marquage.current && aMarquerLus(s)) { marquage.current = true; actionsMessages.marquerMessagesLus(); }
    });
  }, [chargerMessages, actionsMessages]);

  // Rubrique « Actualités immobilières » (tâche 17) : articles validés seulement, servis par la base uniquement si
  // l'interrupteur « portail_actualites_clients » est ouvert. Tant que la base ne l'a pas confirmé (chargement,
  // interrupteur fermé, lecture impossible, base pas encore à jour), rien de la rubrique n'est affiché.
  const [actualites, setActualites] = useState(undefined);
  useEffect(() => {
    let actif = true;
    lireActualites().then((r) => { if (actif) setActualites(sectionActualites(r)); }, () => { if (actif) setActualites(sectionActualites({ error: { message: "lecture impossible" } })); });
    return () => { actif = false; };
  }, []);

  const espace = espaceCharge ? { ...espaceCharge, actualites } : null;

  // Première connexion guidée : décidée UNE fois, quand l'espace est chargé (la carte du conseiller est alors
  // connue). « vu » est écrit dès l'ouverture : l'accueil ne revient jamais tout seul sur ce téléphone, même
  // si le client ferme l'application au milieu. « Revoir la présentation » (bas de page) le rouvre sans rien écrire.
  const [accueil, setAccueil] = useState({ ouvert: false });
  const accueilDecide = useRef(false);
  useEffect(() => {
    if (!espaceCharge || accueilDecide.current) return;
    accueilDecide.current = true;
    const cle = cleAccueil(idCompte);
    const memoire = etatMemoire(lireMemoireAccueil(cle));
    if (!doitAfficherAccueil({ lectureSeule: false, memoire, premiereConnexion })) return;
    ecrireMemoireAccueil(cle);
    setAccueil({ ouvert: true, ...lireAppareil() });
  }, [espaceCharge, idCompte, premiereConnexion]);
  const fermerAccueil = useCallback(() => setAccueil({ ouvert: false }), []);
  const revoirAccueil = useCallback(() => setAccueil({ ouvert: true, ...lireAppareil() }), []);

  // Pastille « Nouveau » (lancement 4h) : décidée UNE fois, quand l'espace est chargé. La date de cette ouverture est
  // mémorisée tout de suite (rien en base) ; les pastilles de cette visite comparent les dates reçues à la visite
  // PRÉCÉDENTE (règles et cas « première visite » dans nouveautesVue.mjs).
  const [nouveautesDepuis, setNouveautesDepuis] = useState(null);
  const visiteDecidee = useRef(false);
  useEffect(() => {
    if (!espaceCharge || visiteDecidee.current) return;
    visiteDecidee.current = true;
    const cle = cleVisite(idCompte);
    const v = visiteAOuverture(lireMemoireVisite(cle), new Date().toISOString());
    if (v.ecrire) ecrireMemoireVisite(cle, v.ecrire);
    setNouveautesDepuis(v.reference);
  }, [espaceCharge, idCompte]);

  const { infos, actions: actionsInfos } = useMonDossier();
  const { pieces, actions: actionsPieces } = useMesPieces();
  const actionsPropositions = useReponsesPropositions(charger);
  const actions = useMemo(() => ({ ...actionsInfos, ...actionsPieces, ...actionsPropositions, envoyerMessage: actionsMessages.envoyerMessage, telecharger: telechargerDocument, deconnexion: onDeconnexion,
    revoirAccueil, fermerAccueil }),
    [actionsInfos, actionsPieces, actionsPropositions, actionsMessages, onDeconnexion, revoirAccueil, fermerAccueil]);

  return (
    <EcranPortail espace={espace ? { ...espace, messages } : null} infos={{ ...infos, telephone: espace?.client?.telephone || "" }} pieces={pieces}
      aujourdhui={aujourdhui()} lectureSeule={false} actions={actions} lecture={LECTURE_PORTAIL} accueil={accueil} nouveautesDepuis={nouveautesDepuis} />
  );
}

export default function PortailClient() {
  const [phase, setPhase] = useState("chargement"); // chargement | connexion | refuse | espace | motdepasse | lieninvalide
  // Lancement 4f : compte connecté (clé de la mémoire de l'accueil) et vraie première connexion (mot de passe
  // tout juste créé depuis le lien d'invitation : connue même quand le téléphone ne peut rien mémoriser).
  const [idCompte, setIdCompte] = useState(null);
  const [premiereConnexion, setPremiereConnexion] = useState(false);
  useEffect(() => { document.title = "Espace client · Profero Invest"; }, []);
  // Le lien est lu UNE fois (état initial) et validé UNE fois (le jeton est à usage unique,
  // même si React rejoue l'effet en développement).
  const [lienInitial] = useState(() => lireLienInvitation(window.location.search));
  const lienTraite = useRef(false);

  const decider = useCallback(async (session) => {
    if (!session) { setPhase("connexion"); return; }
    setIdCompte(session.user?.id ?? null); // lancement 4f : clé de la mémoire de l'accueil (rien d'autre)
    if (populationDuJeton(session.access_token) === POPULATION_CLIENT) {
      // Sous-traitant : son espace. Client (ou réponse impossible) : l'espace client, comme avant
      // (les vues portail_* ne montrent rien d'autre que le dossier du client connecté).
      if (await destinationExterne(session) === CHEMIN_ESPACE_SOUS_TRAITANT) { window.location.replace(CHEMIN_ESPACE_SOUS_TRAITANT); return; }
      setPhase("espace");
      return;
    }
    setPhase("refuse");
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

  if (phase === "chargement") return <Cadre><main className="pc-main" style={{ maxWidth: 460 }}><div className="pc-carte"><Info>Chargement de votre espace…</Info></div></main></Cadre>;
  if (phase === "connexion") return <Cadre><Connexion onConnecte={decider} /></Cadre>;
  if (phase === "motdepasse") return <Cadre><ChoixMotDePasse onTermine={(session) => { setPremiereConnexion(true); decider(session); }} /></Cadre>;
  if (phase === "lieninvalide") {
    return (
      <Cadre>
        <main className="pc-main" style={{ maxWidth: 520 }}>
          <Carte titre="Ce lien n'est plus valable">
            <p style={{ margin: "0 0 16px" }}>Il a peut-être déjà servi, ou il a expiré. Pas d'inquiétude : votre conseiller Profero peut vous en envoyer un nouveau. Si vous avez déjà choisi votre mot de passe, connectez-vous directement.</p>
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
          <Carte titre="Espace réservé aux clients">
            <p style={{ margin: "0 0 16px" }}>Cet espace est réservé aux clients de Profero Invest. Vous êtes connecté avec un autre type de compte.</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a className="pc-btn pc-btn-or" href="/">Retour à l'application Profero</a>
            </div>
          </Carte>
        </main>
      </Cadre>
    );
  }
  return <Espace onDeconnexion={deconnexion} idCompte={idCompte} premiereConnexion={premiereConnexion} />;
}
