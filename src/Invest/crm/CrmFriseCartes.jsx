// src/Invest/crm/CrmFriseCartes.jsx — Vue « Frise & cartes » du CRM Clients (projet crm-frise-cartes, tâches 1 à 3 ;
// frise en 4 phases depuis le projet crm-frise-4-phases, tâche 3).
//
// Une colonne par phase (Mission & stratégie · Recherche · Achat · Suivi) : en tête le nombre de dossiers, un petit trait
// de couleur par dossier et « X à traiter » (ou « rien d'urgent ») ; dessous les cartes de la phase, les plus urgentes
// d'abord (bloqué, en retard, sans date / sans action, sans étape en cours, dans les temps). Cas explicites, affichés
// seulement s'ils comptent un dossier : « Phase indéterminée », « Hors frise », « Phase non lisible ».
// Carte : client, mini-jauge de la phase (●●○○ + jalon en cours, « non renseigné » visible), prochaine action + date
// (rouge si en retard), conseiller, qui agit, et « Faire le point », « Appeler », « Fiche → ».
//
// AUCUN calcul ni lecture en base ici : tout vient de friseCartes.mjs, construit sur les lignes de lignesAvancement
// (mêmes lignes et mêmes filtres que la vue Avancement, passés par CrmV2) et sur les données des jalons lues par CrmV2
// (phasesChargement.js, lectures groupées). Lecture des jalons impossible = dite, aucune phase inventée.
// « Faire le point » ouvre SUR PLACE, dans un panneau latéral (PanneauLateral, comme la fiche client), le chemin de la
// mission et son étape en cours (MissionSurPlace, le même composant que la ligne dépliée de l'Avancement) avec le
// formulaire « Faire le point » déjà ouvert (gesteInitial → PanneauEtape). Une seule carte ouverte à la fois.
// Sans étape en cours : le chemin seul et « choisissez une étape », jamais une étape inventée. Les écritures sont
// celles de PanneauEtape (via CrmEtapePanneau), rien d'autre ; après un enregistrement, `onChange` (le même que
// l'Avancement : message + relecture par CrmV2) recharge la vue, le panneau reste ouvert avec le message du panneau.
// Tâche 3b : dossier décalé = carte grisée, « Décalé · reprise le … », en fin de colonne et hors « à traiter » avant la
// date ; rappel rouge (badge) à partir de la date. « Décaler / Reprendre le dossier » dans le panneau « Faire le point ».
// Tâche 4 : « Clôturer le dossier » (motif obligatoire) dans le même panneau ; un dossier clos / abandonné n'est jamais une
// carte (il part dans la vue « Archives »).
// « Appeler » : lienTelephone (ficheOffres.mjs), le même service que le bandeau de la fiche client.
// Téléphone (767 px, même seuil que useIsMobile et la feuille d'Invest) : les colonnes passent en liste, l'une sous
// l'autre, cartes en une colonne ; les boutons gardent 40 px de haut et passent à la ligne ; le panneau
// « Faire le point » (PanneauLateral, classes inv-fenetre) occupe tout l'écran.
import React, { useMemo, useState } from "react";
import { basculerDepliee } from "../dossiers/ficheDossierVue";
import { friseCartes, ouvrirFaireLePoint, infobulleSansNumero } from "./friseCartes";
import MissionSurPlace from "./MissionSurPlace";
import DecalageDossier from "./DecalageDossier";
import ClotureDossier from "./ClotureDossier";
import { Vide, Discret, PanneauLateral, eur, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const COULEUR_TON = { rouge: ROUGE, orange: ORANGE, gris: GRIS, neutre: BLEU };
const COULEUR_JALON = { fait: VERT, sans_objet: GRIS, a_faire: BLEU, non_renseigne: ORANGE };
const CSS = `
  .crm-colonnes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:start}
  .crm-cas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;align-items:start}
  .crm-colonne{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;min-width:0;border-radius:12px;padding:10px}
  .crm-colonne-tete{display:grid;gap:3px;min-width:0}
  .crm-carte{border-radius:12px;overflow:hidden;display:flex;flex-direction:column;min-width:0}
  .crm-carte-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  @media (max-width:1100px){
    .crm-colonnes{grid-template-columns:repeat(2,minmax(0,1fr))}
  }
  @media (max-width:767px){
    .crm-colonnes{grid-template-columns:minmax(0,1fr)}
    .crm-cas{grid-template-columns:minmax(0,1fr)}
    .crm-colonne{padding:8px}
    .crm-carte-actions{flex-wrap:wrap}
    .crm-carte-actions .inv-btn{min-height:40px;justify-content:center}
  }
`;

function Badge({ badge }) {
  if (!badge) return null;
  const c = COULEUR_TON[badge.ton] || GRIS;
  const plein = badge.style === "plein";
  return (
    <span data-badge-carte={badge.libelle} style={{ fontSize: 11, fontWeight: 800, whiteSpace: "nowrap", borderRadius: 6, padding: "2px 7px",
      color: plein ? "#fff" : c, background: plein ? c : `${c}1f` }}>{badge.libelle}</span>
  );
}

/** En-tête d'une colonne : phase (ou cas explicite), nombre de dossiers, un trait par dossier, « à traiter ». */
function TeteColonne({ T, col }) {
  return (
    <div className="crm-colonne-tete" data-tete-colonne={col.cle}>
      <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".05em", textTransform: "uppercase", color: T.textMuted }}>
        {col.numero ? `Phase ${col.numero}` : "À vérifier"}
      </span>
      <span style={{ fontSize: 14, fontWeight: 900, color: T.text, overflowWrap: "anywhere" }}>{col.libelle}</span>
      <span style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.1, color: T.text }}>{col.nombre} <span style={{ fontSize: 11.5, fontWeight: 600, color: T.textMuted }}>dossier{col.nombre > 1 ? "s" : ""}</span></span>
      <span aria-hidden style={{ display: "flex", gap: 2, flexWrap: "wrap", minHeight: 5 }}>
        {col.traits.map((x) => <span key={x.dossierId} style={{ width: 8, height: 4, borderRadius: 2, background: x.ton === "neutre" ? `${GRIS}55` : COULEUR_TON[x.ton] }} />)}
      </span>
      <span data-a-traiter={col.aTraiter} style={{ fontSize: 11.5, fontWeight: 800, color: col.aTraiter > 0 ? ROUGE : T.textMuted }}>
        {col.aTraiter > 0 ? `${col.aTraiter} à traiter` : "rien d'urgent"}
      </span>
    </div>
  );
}

/** Mini-jauge de la phase : ●●○○ (un point par jalon, couleur de son état) + jalon en cours nommé, état dit en clair. */
function Jauge({ T, c }) {
  if (!c.jauge) {
    return <div data-jauge-carte="sans" style={{ fontSize: 12, fontWeight: 700, color: ORANGE, overflowWrap: "anywhere" }}>{c.raisonPhase}</div>;
  }
  const j = c.jalonEnCours;
  return (
    <div data-jauge-carte={c.jaugePoints} style={{ display: "grid", gap: 2, minWidth: 0 }}>
      <div role="img" aria-label={`${c.phase.libelle} : ${c.jauge.atteints} jalons atteints sur ${c.jauge.total}`} style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 14, letterSpacing: 1 }}>
        {c.jauge.jalons.map((x) => (
          <span key={x.cle} title={`${x.libelle} : ${x.etat === "fait" ? "fait" : x.etat === "sans_objet" ? "sans objet" : x.etat === "a_faire" ? "à faire" : "non renseigné"}`}
            data-etat-jalon={x.etat} style={{ color: COULEUR_JALON[x.etat] || GRIS }}>{x.etat === "fait" || x.etat === "sans_objet" ? "●" : "○"}</span>
        ))}
      </div>
      <div style={{ fontSize: 12, color: T.textSub, overflowWrap: "anywhere" }}>
        {j ? <>Jalon en cours : <b style={{ color: T.text }}>{j.libelle}</b>{" "}
          <span data-etat-jalon-en-cours={j.etat} style={{ fontWeight: 800, color: j.etat === "non_renseigne" ? ORANGE : T.textMuted }}>({j.etatLibelle})</span></>
          : "Tous les jalons de la phase sont atteints"}
      </div>
    </div>
  );
}

function Carte({ T, c, onClient, onFaireLePoint }) {
  const bord = c.urgence.ton === "neutre" ? T.border : COULEUR_TON[c.urgence.ton];
  const ech = c.echeance;
  // Tâche 3b : carte d'un dossier décalé grisée (opacité + fond gris), libellé « Décalé · reprise le … ».
  const d = c.decalage;
  return (
    <article className="crm-carte" data-carte-dossier={c.dossierId} data-urgence={c.urgence.cle} data-decale={c.decale ? "oui" : "non"}
      style={{ border: `1px solid ${T.border}`, borderTop: `4px solid ${bord}`, background: c.decale ? "#f1f5f9" : (T.card || "transparent"), opacity: c.decale && !d?.rappel ? 0.72 : 1 }}>
      <div style={{ padding: "10px 12px", display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 7, flex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 14.5, color: T.text, overflowWrap: "anywhere" }}>{c.client}</div>
            <div style={{ fontSize: 11.5, color: T.textMuted, overflowWrap: "anywhere" }}>
              {[c.reference, c.budget !== null ? eur(c.budget) : c.budgetLibelle].filter(Boolean).join(" · ")}
            </div>
          </div>
          <Badge badge={c.urgence.badge} />
        </div>
        {d && <div data-decalage-carte={d.dateReprise || "non_renseignee"} style={{ fontSize: 12, fontWeight: 800, color: d.ton === "orange" ? ORANGE : GRIS, overflowWrap: "anywhere" }}>
          {d.libelle}{d.rappel ? " · reste décalé jusqu'au clic « Reprendre le dossier »" : ""}
        </div>}
        <Jauge T={T} c={c} />
        <div data-action-carte="oui" style={{ fontSize: 12.5, fontWeight: c.action ? 600 : 800, color: c.action ? T.text : ORANGE, overflowWrap: "anywhere" }}>{c.actionLibelle}</div>
        {ech && <div data-echeance-carte={ech.ton} style={{ fontSize: 12, fontWeight: ech.ton === "rouge" ? 800 : 600, color: ech.ton === "rouge" ? ROUGE : ech.ton === "orange" ? ORANGE : T.textMuted }}>{ech.texte}</div>}
        <div data-qui-carte="oui" style={{ fontSize: 12, color: T.textSub, overflowWrap: "anywhere" }}>
          <span>Conseiller : <b style={{ color: c.conseiller ? T.text : ORANGE }}>{c.conseillerLibelle}</b></span>
          {" · "}{c.quiDoitAgir ? <>qui agit : <b style={{ color: c.urgence.cle === "bloque" ? ROUGE : T.text }}>{c.quiDoitAgir}</b></> : <span style={{ color: T.textMuted }}>sans étape en cours</span>}
        </div>
        <div data-etape-carte="oui" style={{ fontSize: 11.5, color: T.textMuted, overflowWrap: "anywhere" }}>Étape : {c.etape}</div>
        {c.blocages.length > 0 && <div style={{ fontSize: 11.5, color: ROUGE, overflowWrap: "anywhere" }}>{c.blocages.map((b) => `Bloqué (${b.etape}) : ${b.motif}`).join(" · ")}</div>}
      </div>
      <div className="crm-carte-actions" style={{ padding: "8px 12px", borderTop: `1px solid ${T.rowBorder || T.border}` }}>
        <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-faire-le-point-carte="oui" onClick={() => onFaireLePoint(c)}
          title="Ouvre ici l'étape en cours du dossier, formulaire « Faire le point » prêt">Faire le point</button>
        {c.appel
          ? <a className="inv-btn inv-btn-sm" href={c.appel} data-appeler-carte="oui" title={c.telephoneBrut}>Appeler</a>
          : <span title={infobulleSansNumero(c)} style={{ display: "inline-flex" }}>
              <button type="button" className="inv-btn inv-btn-sm" disabled data-appeler-carte="sans-numero" style={{ opacity: .55, cursor: "not-allowed" }}>{c.telephoneLibelle}</button>
            </span>}
        <button type="button" className="inv-btn inv-btn-sm" data-fiche-carte="oui" onClick={() => onClient(c.clientId, c.dossierId)}
          style={{ marginLeft: "auto" }} title="Ouvre la fiche du client, cette mission ouverte d'office">Fiche →</button>
      </div>
    </article>
  );
}

function Colonne({ T, col, onClient, onFaireLePoint }) {
  return (
    <section className="crm-colonne" data-colonne-frise={col.cle} aria-label={`${col.libelle} : ${col.nombre} dossier${col.nombre > 1 ? "s" : ""}`}
      style={{ border: `1px solid ${T.border}`, background: T.accentBg || `${BLEU}0d` }}>
      <TeteColonne T={T} col={col} />
      {col.cartes.length === 0
        ? <div style={{ fontSize: 12, color: T.textMuted }}>Aucun dossier dans cette phase.</div>
        : col.cartes.map((c) => <Carte key={c.dossierId} T={T} c={c} onClient={onClient} onFaireLePoint={onFaireLePoint} />)}
    </section>
  );
}

/**
 * Panneau latéral « Faire le point » d'un dossier : en tête client, référence, « Fiche client → » et « Fermer » ; dessous
 * le chemin de la mission et l'étape ouverte (MissionSurPlace). Le message renvoyé par le panneau d'étape s'affiche ici.
 */
function PanneauPoint({ T, point, enCours, donnees, profil, aujourdhui, etape, message, onEtape, onChange, onFiche, onFermer }) {
  // Tâche 3b : le dossier lu par CrmV2 (colonnes de décalage comprises) et le collaborateur connecté (auteur du geste).
  const dossier = (donnees?.dossiers || []).find((d) => d.id === point.dossierId) || null;
  const email = String(profil?.email || "").trim().toLowerCase();
  const monId = email ? (donnees?.utilisateurs || []).find((u) => String(u.email || "").trim().toLowerCase() === email)?.id || "" : "";
  return (
    <PanneauLateral T={T} largeur={860} titre={point.client || "Client sans nom"} sousTitre={point.reference ? `Dossier ${point.reference}` : "Dossier sans référence"} onFermer={onFermer}
      actions={<button type="button" className="inv-btn inv-btn-sm" data-fiche-panneau="oui" onClick={onFiche} title="Ouvre la fiche du client, cette mission ouverte d'office">Fiche client →</button>}>
      <div data-panneau-faire-le-point={point.dossierId} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 10, minWidth: 0 }}>
        {message && <div role="status" data-message-point="oui" style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 10, background: T.accentBg || `${BLEU}14`, color: T.text }}>{message}</div>}
        {dossier && <DecalageDossier T={T} dossier={dossier} monId={monId} aujourdhui={aujourdhui} onEnregistre={onChange} />}
        {dossier && <ClotureDossier T={T} dossier={dossier} profil={profil} aujourdhui={aujourdhui} onEnregistre={onChange} />}
        <MissionSurPlace T={T} dossier={{ id: point.dossierId, reference: point.reference, enCours }} etapes={donnees?.etapes || []}
          utilisateurs={donnees?.utilisateurs || []} taches={donnees?.taches || []} profil={profil} etape={etape} onEtape={onEtape} onChange={onChange}
          gesteInitial={point.gesteInitial} />
      </div>
    </PanneauLateral>
  );
}

export default function CrmFriseCartes({ T, lignes, clients = [], aujourdhui, erreur, onClient, donnees = null, profil = null, onChange, phases = null }) {
  const [point, setPoint] = useState(null);          // dossier ouvert dans le panneau « Faire le point » (une seule carte à la fois)
  const [etapeOuverte, setEtapeOuverte] = useState(null); // étape ouverte sous le chemin (par défaut l'étape en cours)
  const [ouvertures, setOuvertures] = useState(0);   // rejoue l'ouverture du formulaire à chaque clic
  const [message, setMessage] = useState("");        // confirmation renvoyée par le panneau d'étape
  const vue = useMemo(() => friseCartes({ lignes, clients, aujourdhui, phases }), [lignes, clients, aujourdhui, phases]);

  const faireLePoint = (c) => {
    const n = ouvertures + 1;
    const o = ouvrirFaireLePoint(c, n);
    setOuvertures(n); setMessage(""); setPoint(o); setEtapeOuverte(o?.etape ?? null);
  };
  const fermer = () => { setPoint(null); setEtapeOuverte(null); setMessage(""); };
  // Après une écriture : message du panneau gardé ici, puis le même rappel que l'Avancement (message + relecture par CrmV2).
  const apresEcriture = (texte) => { setMessage(texte || ""); onChange?.(texte); };
  // Dossier relu après rechargement (s'il est toujours dans les lignes) : un dossier clos passe le panneau en lecture seule.
  const lignePoint = point ? lignes.find((l) => l.dossierId === point.dossierId) : null;

  if (erreur) return <Vide T={T} titre="Frise & cartes indisponible" texte={`Les dossiers ou leurs étapes n'ont pas pu être lus (${erreur}). Réessayez avec « Actualiser ».`} />;
  if (!phases) return <Discret T={T}>Lecture des jalons des dossiers…</Discret>;

  const legende = [[ROUGE, "bloqué / en retard / reprise prévue atteinte"], [ORANGE, "sans date ou sans action"], [GRIS, "sans étape en cours (à clore ?) ou décalé"]];

  return (
    <div data-vue-frise-cartes="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 14 }}>
      <style>{CSS}</style>
      {vue.erreursPhases.length > 0 && (
        <div role="alert" data-phases-illisibles="oui" style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 10, background: `${ROUGE}14`, color: ROUGE, overflowWrap: "anywhere" }}>
          Jalons : lecture impossible ({vue.erreursPhases.join(" · ")}). Aucune phase n'est calculée : les dossiers sont listés dans « Phase non lisible ». Réessayez avec « Actualiser ».
        </div>
      )}
      <div data-legende-frise="oui" style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11.5, color: T.textMuted }}>
        <span>{vue.total} dossier{vue.total > 1 ? "s" : ""} en cours · {vue.aTraiter} à traiter · dans chaque phase, les plus urgents d'abord</span>
        {legende.map(([c, l]) => <span key={l} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><span style={{ width: 14, height: 4, borderRadius: 2, background: c }} />{l}</span>)}
      </div>
      {vue.total === 0 && <Vide T={T} titre="Aucun dossier" texte="Aucun dossier en cours ne correspond aux filtres." />}
      <div className="crm-colonnes" role="group" aria-label="Les 4 phases du parcours" data-cartes-crm="oui">
        {vue.colonnes.map((col) => <Colonne key={col.cle} T={T} col={col} onClient={onClient} onFaireLePoint={faireLePoint} />)}
      </div>
      {vue.cas.length > 0 && (
        <div className="crm-cas" role="group" aria-label="Dossiers à vérifier, hors des 4 phases" data-cas-frise="oui">
          {vue.cas.map((col) => <Colonne key={col.cle} T={T} col={col} onClient={onClient} onFaireLePoint={faireLePoint} />)}
        </div>
      )}
      {point && (
        <PanneauPoint T={T} point={point} enCours={lignePoint ? !!lignePoint.enCours : point.enCours} donnees={donnees} profil={profil} aujourdhui={aujourdhui}
          etape={etapeOuverte} message={message} onEtape={(cle) => setEtapeOuverte((x) => basculerDepliee(x, cle))} onChange={apresEcriture}
          onFiche={() => onClient(point.clientId, point.dossierId)} onFermer={fermer} />
      )}
    </div>
  );
}
