// src/Portail/PortailEcran.jsx — AFFICHAGE de l'espace client Profero Invest (/espace-client).
//
// Composants d'affichage purs : aucune connexion, aucun appel à la base, aucune fonction serveur.
// Toutes les données arrivent en paramètre (props) ; toute écriture passe par une fonction
// reçue dans `actions`, fournie par la partie chargement (PortailClient.jsx, MonDossier.jsx,
// MesPieces.jsx). Le même écran sert :
//   - au client connecté (lectureSeule = false) ;
//   - à l'aperçu « Voir comme le client » du bureau (lectureSeule = true) : aucun bouton
//     d'écriture, aucune saisie, aucun dépôt, pas de déconnexion ; aucune action n'est appelée.
//
// Une erreur de chargement n'est JAMAIS présentée comme « rien à afficher » : chaque section
// distingue chargement, erreur et vide (etatSection() dans portailVue.mjs).
import React, { useState } from "react";
import MonDossierEcran from "./MonDossierEcran";
import MesPiecesEcran from "./MesPiecesEcran";
import { bonjour, etapesTriees, tachesClient, dateFr, LETTRE, STATUT_DOSSIER } from "./portailVue";

const LOGO = "/logos/profero-invest-h.png";
export const C = { fond: "#f7f1e5", carte: "#ffffff", texte: "#111827", doux: "#667085", bord: "rgba(15,23,42,.12)", marine: "#071426", or: "#d6a84c", orFonce: "#b8872c",
  vert: "#16a34a", bleu: "#2563eb", ambre: "#b45309", rouge: "#b91c1c" };
const TON = { fait: C.vert, actif: C.bleu, attente: C.ambre, neutre: C.doux };

// Styles de l'espace (classes pc-*, sans règle globale) : partagés avec l'aperçu du bureau
// (ApercuClient.jsx), qui les injecte sans toucher à html/body ni occuper toute la hauteur.
export const CSS_ESPACE = `
  .pc-racine{min-height:100vh;background:${C.fond};color:${C.texte};font-family:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%}
  .pc-racine *{box-sizing:border-box}
  .pc-entete{background:#fff;color:${C.texte};border-bottom:3px solid ${C.or}}
  .pc-entete-in{max-width:960px;margin:0 auto;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px}
  .pc-main{max-width:960px;margin:0 auto;padding:20px 16px 48px;display:flex;flex-direction:column;gap:16px}
  .pc-carte{background:${C.carte};border:1px solid ${C.bord};border-radius:16px;padding:16px 18px}
  .pc-h2{margin:0 0 10px;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:${C.doux}}
  .pc-btn{font:inherit;font-weight:700;font-size:14px;border-radius:10px;border:1px solid ${C.bord};background:#fff;color:${C.texte};padding:9px 14px;cursor:pointer;min-height:40px}
  .pc-btn:disabled{opacity:.6;cursor:default}
  .pc-btn-or{background:linear-gradient(135deg,#fff0c8,${C.or});border-color:${C.or};color:${C.marine}}
  .pc-input{font:inherit;font-size:16px;width:100%;padding:11px 12px;border:1px solid ${C.bord};border-radius:10px;background:#fff;color:${C.texte}}
  .pc-ligne{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-top:1px solid ${C.bord}}
  .pc-ligne:first-of-type{border-top:0}
  .pc-pastille{display:inline-block;font-size:12px;font-weight:800;border-radius:999px;padding:2px 9px;white-space:nowrap}
  .pc-etapes{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
  @media (max-width:520px){.pc-ligne{flex-direction:column;align-items:flex-start;gap:6px}}
`;
// Écran plein du client : même styles + marge du document à zéro.
const CSS = `
  html,body{margin:0}
${CSS_ESPACE}`;
export const Pastille = ({ ton, children }) => (
  <span className="pc-pastille" style={{ color: TON[ton] || C.doux, background: `${TON[ton] || C.doux}14`, border: `1px solid ${TON[ton] || C.doux}35` }}>{children}</span>
);
export const Carte = ({ titre, children }) => <section className="pc-carte"><h2 className="pc-h2">{titre}</h2>{children}</section>;
export const Erreur = ({ children }) => <div role="alert" style={{ color: C.rouge, fontSize: 14 }}>{children}</div>;
export const Info = ({ children }) => <div style={{ color: C.doux, fontSize: 14 }}>{children}</div>;

/** En-tête et fond de l'espace client. Le bouton « Se déconnecter » n'existe jamais en lecture seule. */
export function CadrePortail({ children, onDeconnexion, lectureSeule = false }) {
  return (
    <div className="pc-racine">
      <style>{CSS}</style>
      <header className="pc-entete"><div className="pc-entete-in">
        <img src={LOGO} alt="Profero Invest" style={{ height: 34, objectFit: "contain" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 13 }}>
          <span style={{ color: C.marine, fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase" }}>Espace client</span>
          {onDeconnexion && !lectureSeule && <button className="pc-btn" onClick={onDeconnexion} style={{ minHeight: 34, padding: "5px 11px", fontSize: 13 }}>Se déconnecter</button>}
        </div>
      </div></header>
      {children}
    </div>
  );
}

/** Ligne d'un document partagé. `telecharger(doc)` (partie chargement) rend true si le document a pu être ouvert. */
function Document({ doc, telecharger, lectureSeule }) {
  const [etat, setEtat] = useState("");
  const avecBouton = !lectureSeule && typeof telecharger === "function";
  const lancer = async () => {
    setEtat("…");
    const ok = await telecharger(doc);
    setEtat(ok ? "" : "Téléchargement indisponible pour le moment. Réessayez ou contactez votre conseiller.");
  };
  return (
    <div className="pc-ligne">
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{doc.libelle}</div>
        <div style={{ color: C.doux, fontSize: 13 }}>Partagé le {dateFr(doc.partage_le)}</div>
        {etat && etat !== "…" && <Erreur>{etat}</Erreur>}
      </div>
      {avecBouton && <button className="pc-btn" onClick={lancer} disabled={etat === "…"} aria-label={`Télécharger ${doc.libelle}`}>{etat === "…" ? "Ouverture…" : "Télécharger"}</button>}
    </div>
  );
}

/**
 * Contenu de l'espace client (sans l'en-tête).
 *
 * @param espace   null pendant le chargement, sinon { client, dossiers, etapes, taches, documents, evenements }
 *                 où chaque section est le résultat d'etatSection() ({ etat: "ok"|"vide"|"erreur", lignes }).
 * @param infos    « Mes informations » : { etat: "chargement"|"pret"|"erreur", reponses, connu, telephone }.
 * @param pieces   « Pièces à nous transmettre » : { etat: "chargement"|"pret"|"erreur", demandees, depots }.
 * @param aujourdhui  date du jour "AAAA-MM-JJ" (sert aux tâches en retard).
 * @param lectureSeule  vrai pour l'aperçu du bureau : aucune action d'écriture n'est affichée ni appelée.
 * @param actions  fonctions de la partie chargement (ignorées en lecture seule) :
 *                 telecharger(doc), enregistrerReponse(section, donnees, soumettre), majTelephone(tel),
 *                 rechargerInfos(), deposer(fichier, pieceCle, libelle), rechargerPieces().
 */
export function EspaceClientEcran({ espace, infos, pieces, aujourdhui, lectureSeule = false, actions = {} }) {
  const a = lectureSeule ? {} : actions;
  if (!espace) return <main className="pc-main"><Info>Chargement de votre espace…</Info></main>;
  const { dossiers, etapes, taches, documents, evenements } = espace;
  const t = tachesClient(taches.lignes, aujourdhui);
  return (
    <main className="pc-main">
      <div>
        <h1 style={{ margin: 0, fontSize: 28 }}>{bonjour(espace.client)}</h1>
        <p style={{ margin: "4px 0 0", color: C.doux }}>Voici l'avancement de votre accompagnement.</p>
      </div>

      {dossiers.etat === "erreur" && <Carte titre="Votre dossier"><Erreur>Impossible d'afficher votre dossier pour le moment. Réessayez plus tard ou contactez votre conseiller.</Erreur></Carte>}
      {dossiers.etat === "vide" && <Carte titre="Votre dossier"><Info>Aucun dossier n'est partagé pour le moment. Votre conseiller vous le présentera ici dès qu'il sera prêt.</Info></Carte>}
      {dossiers.lignes.map((d) => (
        <Carte key={d.id} titre={`Votre dossier ${d.reference || ""}`.trim()}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", marginBottom: 12 }}>
            <strong style={{ fontSize: 18 }}>{d.libelle || "Accompagnement Profero Invest"}</strong>
            <Pastille ton={d.statut === "clos" ? "fait" : d.statut === "suspendu" ? "attente" : "actif"}>{STATUT_DOSSIER[d.statut] || d.statut}</Pastille>
          </div>
          <div style={{ color: C.doux, fontSize: 14, marginBottom: 12 }}>
            {d.date_ouverture && <>Ouvert le {dateFr(d.date_ouverture)}</>}
            {LETTRE[d.lettre_mission_statut] && <> · Lettre de mission : {LETTRE[d.lettre_mission_statut].toLowerCase()}{d.lettre_mission_signee_le && d.lettre_mission_statut === "signee" ? ` le ${dateFr(d.lettre_mission_signee_le)}` : ""}</>}
          </div>
          {etapes.etat === "erreur"
            ? <Erreur>Impossible d'afficher les étapes pour le moment.</Erreur>
            : <div className="pc-etapes">{etapesTriees(etapes.lignes.filter((e) => e.dossier_id === d.id)).map((e) => (
                <div key={e.id} style={{ border: `1px solid ${C.bord}`, borderRadius: 12, padding: "10px 12px" }}>
                  <div style={{ fontWeight: 700, marginBottom: 6 }}>{e.titre}</div>
                  <Pastille ton={e.ton}>{e.statut}</Pastille>
                </div>))}</div>}
        </Carte>
      ))}

      <Carte titre="Mes informations">
        <MonDossierEcran {...infos} lectureSeule={lectureSeule}
          onEnregistrer={a.enregistrerReponse} onMajTelephone={a.majTelephone} onRecharger={a.rechargerInfos} />
      </Carte>

      <Carte titre="Pièces à nous transmettre">
        <MesPiecesEcran {...pieces} lectureSeule={lectureSeule} onDeposer={a.deposer} onRecharger={a.rechargerPieces} />
      </Carte>

      <Carte titre="Ce qui vous concerne">
        {taches.etat === "erreur" ? <Erreur>Impossible d'afficher vos tâches pour le moment.</Erreur>
          : taches.etat === "vide" ? <Info>Rien à faire de votre côté pour le moment.</Info>
          : <>
              {t.aFaire.length === 0 && <Info>Rien à faire de votre côté pour le moment.</Info>}
              {t.aFaire.map((x) => (
                <div className="pc-ligne" key={x.id}>
                  <div><div style={{ fontWeight: 700 }}>{x.titre}</div>{x.etape && <div style={{ color: C.doux, fontSize: 13 }}>{x.etape}</div>}</div>
                  <div style={{ whiteSpace: "nowrap", fontSize: 13, color: x.enRetard ? C.rouge : C.doux }}>{x.echeance ? `${x.enRetard ? "À faire depuis le " : "Pour le "}${dateFr(x.echeance)}` : "À faire"}</div>
                </div>))}
              {t.terminees.length > 0 && <details style={{ marginTop: 8 }}><summary style={{ cursor: "pointer", color: C.doux, fontSize: 14 }}>Terminées ({t.terminees.length})</summary>
                {t.terminees.map((x) => <div className="pc-ligne" key={x.id}><div>{x.titre}</div><Pastille ton="fait">Terminée</Pastille></div>)}</details>}
            </>}
      </Carte>

      <Carte titre="Vos documents">
        {documents.etat === "erreur" ? <Erreur>Impossible d'afficher vos documents pour le moment.</Erreur>
          : documents.etat === "vide" ? <Info>Aucun document n'est partagé pour le moment.</Info>
          : documents.lignes.map((doc) => <Document key={doc.id} doc={doc} telecharger={a.telecharger} lectureSeule={lectureSeule} />)}
      </Carte>

      <Carte titre="Dernières nouvelles">
        {evenements.etat === "erreur" ? <Erreur>Impossible d'afficher les dernières nouvelles pour le moment.</Erreur>
          : evenements.etat === "vide" ? <Info>Aucune nouvelle pour le moment.</Info>
          : evenements.lignes.map((e) => <div className="pc-ligne" key={e.id}><div>{e.resume}</div><div style={{ color: C.doux, fontSize: 13, whiteSpace: "nowrap" }}>{dateFr(e.survenu_le)}</div></div>)}
      </Carte>
    </main>
  );
}

/**
 * Écran complet de l'espace client (en-tête + contenu), tel que le client le voit.
 * Mêmes paramètres qu'EspaceClientEcran ; `actions.deconnexion` affiche « Se déconnecter » (jamais en lecture seule).
 */
export default function EcranPortail(props) {
  const { lectureSeule = false, actions = {} } = props;
  return (
    <CadrePortail onDeconnexion={lectureSeule ? undefined : actions.deconnexion} lectureSeule={lectureSeule}>
      <EspaceClientEcran {...props} />
    </CadrePortail>
  );
}
