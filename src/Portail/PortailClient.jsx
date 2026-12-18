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
// Police de l'habillage « Clarté Profero » (Manrope), servie par l'application : aucune requête vers Google Fonts.
import "./polices";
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
import { POPULATION_CLIENT, populationDuJeton, etatSection } from "./portailVue";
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
// Lancement 5b : arrivée par le lien de l'e-mail d'invitation, création du mot de passe, erreurs traduites
// (module pur premiereConnexionVue.mjs) ; ce qu'est devenu le lien est mémorisé sur le téléphone (empreinte seulement).
import {
  lireArrivee, adresseANettoyer, decisionArrivee, casErreurLien, casErreurMotDePasse, casMotDePasseVersEcran,
  ecranLien, ecranAutreCompte, textesCreation, textesConfirmation, reglesMotDePasse, controleAvantEnvoi,
  messageMotDePasse, CONSEIL_MOT_DE_PASSE, AIDE_LIEN, cleMemoireLien, lireMemoireLien, valeurMemoireLien,
} from "./premiereConnexionVue";
import { lireMemoireLienBrute, ecrireMemoireLien } from "./memoireLien";

const aujourdhui = () => new Date().toISOString().slice(0, 10);
/** Colonnes des étapes avant la tâche 5b (vue sans client_doit_agir). */
const COLONNES_ETAPES_T5 = "id,dossier_id,etape,statut,date_debut,date_fin";
/** Colonnes des propositions avant la tâche 10 (vue sans l'état de la réponse). */
const COLONNES_PROPOSITIONS_T9 = "id,envoye_le,titre,accroche,description,strategie,ville,secteur,adresse,points_forts,indicateurs,financement,logements,risques,mentions,valide_jusquau";

/**
 * Champ mot de passe avec un bouton « Afficher / Masquer » (lancement 4e, C3).
 * Le bouton est de type « button » : il ne valide jamais le formulaire.
 */
function ChampMotDePasse({ id, value, onChange, autoComplete, nomChamp, decritPar }) {
  const [visible, setVisible] = useState(false);
  const l = libelleVoirMotDePasse(visible, nomChamp);
  return (
    <div className="pc-mdp">
      <input id={id} className="pc-input" type={typeChampMotDePasse(visible)} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        aria-describedby={decritPar} value={value} onChange={onChange} />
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

/** Le téléphone se dit-il connecté à internet ? (inconnu = oui : seul un « non » explicite compte) */
const enLigne = () => (typeof navigator === "undefined" || navigator.onLine !== false);

/** Bloc « Besoin d'un nouveau lien ? » (lancement 5b) : conseiller ou contact@groupe-profero.com, rien ne part tout seul. */
function AideLien() {
  return (
    <div className="pc-aide">
      <p className="pc-aide-titre">{AIDE_LIEN.titre}</p>
      <p className="pc-aide-texte">{AIDE_LIEN.texte}</p>
      <a className="pc-aide-lien" href={AIDE_LIEN.lien}>{AIDE_LIEN.email}</a>
    </div>
  );
}

/**
 * Création du mot de passe depuis le lien de l'e-mail (lancement 5b) : règles affichées AVANT la saisie et
 * cochées au fil de la frappe, erreurs traduites (premiereConnexionVue.mjs), saisie conservée en cas d'échec,
 * puis confirmation qui rappelle l'adresse de connexion. « Découvrir mon espace » ouvre l'espace et la
 * présentation de la première connexion (4f).
 */
function ChoixMotDePasse({ type, email, cleLien, onTermine, onLienPerime }) {
  const t = textesCreation(type);
  const [mdp, setMdp] = useState("");
  const [conf, setConf] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [cree, setCree] = useState(null); // { session, email } une fois le mot de passe enregistré
  const regles = reglesMotDePasse(mdp, conf);
  const valider = async (ev) => {
    ev.preventDefault();
    if (envoi) return;
    const probleme = controleAvantEnvoi(mdp, conf);
    if (probleme) { setErreur(probleme); return; }
    if (!enLigne()) { setErreur(messageMotDePasse({ cas: "reseau" })); return; }
    setEnvoi(true); setErreur("");
    let error = null;
    try { ({ error } = await supabase.auth.updateUser({ password: mdp })); } catch (e) { error = e; }
    if (error) {
      setEnvoi(false);
      const c = casErreurMotDePasse(error, { enLigne: enLigne() });
      const ecran = casMotDePasseVersEcran(c.cas);
      if (ecran) { onLienPerime(ecran); return; }
      setErreur(messageMotDePasse(c));
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (cleLien) ecrireMemoireLien(cleLien, valeurMemoireLien("cree", data.session?.user?.id));
    setCree({ session: data.session, email: data.session?.user?.email || email });
  };
  if (cree) {
    const c = textesConfirmation(type, cree.email);
    return (
      <main className="pc-main" style={{ maxWidth: 460 }}>
        <section className="pc-hero">
          <p className="pc-surtitre">{t.surtitre}</p>
          <h1 className="pc-titre">{c.titre}</h1>
          <div className="pc-filet" />
        </section>
        <div className="pc-carte" role="status">
          <p style={{ margin: "0 0 16px" }}>{c.texte}</p>
          <button className="pc-btn pc-btn-or" type="button" style={{ width: "100%", minHeight: 50 }} onClick={() => onTermine(cree.session)}>{c.bouton}</button>
        </div>
      </main>
    );
  }
  return (
    <main className="pc-main" style={{ maxWidth: 460 }}>
      <section className="pc-hero">
        <p className="pc-surtitre">{t.surtitre}</p>
        <h1 className="pc-titre">{t.titre}</h1>
        <p className="pc-intro">{t.intro}</p>
        <div className="pc-filet" />
      </section>
      <form className="pc-carte" onSubmit={valider} noValidate>
        {email && <p className="pc-compte">{t.compte} : <strong>{email}</strong></p>}
        {/* Adresse lue par les gestionnaires de mots de passe du téléphone (enregistrement au bon compte). */}
        <input type="email" name="username" autoComplete="username" value={email || ""} readOnly hidden aria-hidden="true" />
        <div className="pc-regles" id="pc-regles">
          <p className="pc-regles-titre">Votre mot de passe doit contenir</p>
          <ul>
            {regles.map((r) => (
              <li key={r.cle} data-ok={r.ok ? "oui" : "non"}>
                <span className="pc-regles-coche" aria-hidden="true">{r.ok ? "✓" : "•"}</span>
                <span>{r.texte}<span className="pc-sr">{r.ok ? " : c'est bon" : " : pas encore"}</span></span>
              </li>
            ))}
          </ul>
          <p className="pc-regles-conseil">{CONSEIL_MOT_DE_PASSE}</p>
        </div>
        <label className="pc-libelle" htmlFor="pc-nmdp">{t.champ}</label>
        <ChampMotDePasse id="pc-nmdp" autoComplete="new-password" nomChamp="le nouveau mot de passe" decritPar="pc-regles" value={mdp} onChange={(e) => setMdp(e.target.value)} />
        <label className="pc-libelle" style={{ marginTop: 16 }} htmlFor="pc-cmdp">{t.confirmation}</label>
        <ChampMotDePasse id="pc-cmdp" autoComplete="new-password" nomChamp="la confirmation du mot de passe" decritPar="pc-regles" value={conf} onChange={(e) => setConf(e.target.value)} />
        {erreur && <div style={{ marginTop: 12 }}><Erreur>{erreur}</Erreur></div>}
        <button className="pc-btn pc-btn-or" type="submit" disabled={envoi} style={{ width: "100%", marginTop: 20, minHeight: 50 }}>{envoi ? t.boutonEnCours : t.bouton}</button>
      </form>
    </main>
  );
}

/** Écran d'un lien qui ne peut pas servir (lancement 5b) : titre, explication, issue ; jamais un écran vide. */
function EcranLien({ cas, session, peutReessayer, onAction }) {
  const e = ecranLien(cas, { session, peutReessayer });
  return (
    <main className="pc-main" style={{ maxWidth: 520 }}>
      <Carte titre={e.titre}>
        <div role="alert">
          <p style={{ margin: "0 0 12px" }}>{e.texte}</p>
          {e.complement && <p style={{ margin: "0 0 16px" }}>{e.complement}</p>}
        </div>
        <div className="pc-actions-lien">
          <button className="pc-btn pc-btn-or" type="button" onClick={() => onAction(e.principal.action)}>{e.principal.texte}</button>
        </div>
        {e.aide && <AideLien />}
      </Carte>
    </main>
  );
}

/** Un compte est déjà connecté sur ce téléphone (lancement 5b) : le client choisit, le lien n'est pas encore utilisé. */
function EcranAutreCompte({ email, onUtiliser, onRester }) {
  const e = ecranAutreCompte(email);
  return (
    <main className="pc-main" style={{ maxWidth: 520 }}>
      <Carte titre={e.titre}>
        <p style={{ margin: "0 0 16px", overflowWrap: "anywhere" }}>{e.texte}</p>
        <div className="pc-actions-lien">
          <div>
            <button className="pc-btn pc-btn-or" type="button" style={{ width: "100%", minHeight: 50 }} onClick={onUtiliser}>{e.utiliser}</button>
            <p className="pc-detail" style={{ overflowWrap: "anywhere" }}>{e.utiliserDetail}</p>
          </div>
          <button className="pc-btn" type="button" style={{ overflowWrap: "anywhere" }} onClick={onRester}>{e.rester}</button>
        </div>
      </Carte>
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
    // Étapes : client_doit_agir = le bureau attend le client sur cette étape (tâche 5b) ; updated_at = date de
    // dernière modification de l'étape (tâche 4l du lancement : « Dernière mise à jour le … » en haut de page).
    // Si la vue ne porte pas encore updated_at, on relit les colonnes de la tâche 5b (la date n'est alors pas
    // affichée, jamais inventée) ; si elle ne porte pas non plus client_doit_agir, celles de la tâche 5 : même
    // écran qu'avant, jamais une erreur pour une indication manquante.
    const lireEtapes = async () => {
      const manque = (r, col) => r.error && new RegExp(col).test(`${r.error.message || ""} ${r.error.details || ""} ${r.error.hint || ""}`);
      const r4l = await lire("portail_etapes", "id,dossier_id,etape,statut,date_debut,date_fin,client_doit_agir,updated_at");
      if (!manque(r4l, "updated_at")) return r4l;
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
      lire("portail_dossier", "id,reference,libelle,statut,date_ouverture,lettre_mission_statut,lettre_mission_signee_le,date_reprise_prevue"),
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
  // Lancement 4f : compte connecté (clé de la mémoire de l'accueil) et vraie première connexion (mot de passe
  // tout juste créé depuis le lien d'invitation : connue même quand le téléphone ne peut rien mémoriser).
  const [idCompte, setIdCompte] = useState(null);
  const [premiereConnexion, setPremiereConnexion] = useState(false);
  useEffect(() => { document.title = "Espace client · Profero Invest"; }, []);
  // Lancement 5b : l'adresse est lue UNE fois (état initial) ; le lien est vérifié au plus une fois par
  // geste du client (le jeton est à usage unique, même si React rejoue l'effet en développement).
  // Le jeton reste en mémoire de la page seulement (bouton « Réessayer » après une coupure de réseau).
  const [arrivee] = useState(() => lireArrivee(window.location.search, window.location.hash));
  // chargement | verification | connexion | refuse | espace | motdepasse | lieninvalide | autrecompte
  const [phase, setPhase] = useState(() => (adresseANettoyer(arrivee) ? "verification" : "chargement"));
  const lienTraite = useRef(false);
  const cleLien = arrivee.etat === "lien" ? cleMemoireLien(arrivee.tokenHash) : null;
  const [casLien, setCasLien] = useState(null);
  const [emailCompte, setEmailCompte] = useState("");
  const [sessionExistante, setSessionExistante] = useState(null);
  // « Utiliser mon lien » déconnecte d'abord l'autre compte : cette déconnexion-là ne renvoie pas à la connexion.
  const deconnexionVoulue = useRef(false);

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

  const montrerEcranLien = useCallback((cas) => { setCasLien(cas); setPhase("lieninvalide"); }, []);

  // Vérification du lien par Supabase (seul juge : lien expiré, déjà utilisé, abîmé). Toute erreur est traduite.
  const verifierLien = useCallback(async () => {
    if (arrivee.etat !== "lien") { setPhase("connexion"); return; }
    setPhase("verification");
    let reponse;
    try { reponse = await supabase.auth.verifyOtp({ token_hash: arrivee.tokenHash, type: arrivee.type }); }
    catch (e) { reponse = { data: null, error: e }; }
    const { data, error } = reponse || {};
    if (error || !data?.session) { montrerEcranLien(casErreurLien(error || null, { tokenHash: arrivee.tokenHash, enLigne: enLigne() })); return; }
    if (populationDuJeton(data.session.access_token) !== POPULATION_CLIENT) { setPhase("refuse"); return; }
    ecrireMemoireLien(cleLien, valeurMemoireLien("ouvert", data.session.user?.id));
    setEmailCompte(data.session.user?.email || "");
    setPhase("motdepasse");
  }, [arrivee, cleLien, montrerEcranLien]);

  useEffect(() => {
    // Lien reçu par courriel (?token_hash=…&type=invite|recovery) ou erreur ramenée par Supabase (#error=…) :
    // retiré de l'adresse AVANT toute vérification (à usage unique, jamais gardé dans l'historique du
    // navigateur ni visible sur une capture d'écran), puis traité. Le hook d'accès refuse tout compte qui
    // n'est pas un client lié.
    if (adresseANettoyer(arrivee)) {
      if (!lienTraite.current) {
        lienTraite.current = true;
        window.history.replaceState({}, "", window.location.pathname);
        (async () => {
          const memoire = cleLien ? lireMemoireLien(lireMemoireLienBrute(cleLien)) : null;
          const { data } = await supabase.auth.getSession();
          const s = data?.session || null;
          setSessionExistante(s);
          const d = decisionArrivee({ arrivee, memoire, session: s ? { id: s.user?.id, email: s.user?.email } : null });
          if (d.action === "ecran") { montrerEcranLien(d.cas); return; }
          if (d.action === "motdepasse") { setEmailCompte(s.user?.email || ""); setPhase("motdepasse"); return; }
          if (d.action === "autreCompte") { setPhase("autrecompte"); return; }
          verifierLien();
        })();
      }
    } else {
      supabase.auth.getSession().then(({ data }) => decider(data.session));
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT" && !deconnexionVoulue.current) setPhase("connexion"); });
    return () => subscription.unsubscribe();
  }, [decider, arrivee, cleLien, montrerEcranLien, verifierLien]);

  const deconnexion = useCallback(async () => { await supabase.auth.signOut(); setPhase("connexion"); }, []);
  // Autre compte connecté : déconnecté de CE téléphone seulement (ses autres appareils restent connectés), puis lien vérifié.
  const utiliserLien = useCallback(async () => {
    setPhase("verification");
    deconnexionVoulue.current = true;
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* sans conséquence : la session du lien remplacera l'ancienne */ }
    deconnexionVoulue.current = false;
    setSessionExistante(null);
    verifierLien();
  }, [verifierLien]);
  const actionEcranLien = useCallback((action) => {
    if (action === "reessayer") { verifierLien(); return; }
    if (action === "espace" && sessionExistante) { decider(sessionExistante); return; }
    setPhase("connexion");
  }, [verifierLien, decider, sessionExistante]);

  if (phase === "chargement") return <Cadre><main className="pc-main" style={{ maxWidth: 460 }}><div className="pc-carte"><Info>Chargement de votre espace…</Info></div></main></Cadre>;
  if (phase === "verification") return <Cadre><main className="pc-main" style={{ maxWidth: 460 }}><div className="pc-carte" role="status"><Info>Vérification de votre lien…</Info></div></main></Cadre>;
  if (phase === "connexion") return <Cadre><Connexion onConnecte={decider} /></Cadre>;
  if (phase === "motdepasse") {
    return (
      <Cadre>
        <ChoixMotDePasse type={arrivee.type} email={emailCompte} cleLien={cleLien} onLienPerime={montrerEcranLien}
          onTermine={(session) => { setPremiereConnexion(true); decider(session); }} />
      </Cadre>
    );
  }
  if (phase === "autrecompte") {
    return <Cadre><EcranAutreCompte email={sessionExistante?.user?.email || ""} onUtiliser={utiliserLien} onRester={() => decider(sessionExistante)} /></Cadre>;
  }
  if (phase === "lieninvalide") {
    return <Cadre><EcranLien cas={casLien} session={!!sessionExistante} peutReessayer={arrivee.etat === "lien"} onAction={actionEcranLien} /></Cadre>;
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
