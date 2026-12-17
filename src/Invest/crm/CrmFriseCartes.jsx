// src/Invest/crm/CrmFriseCartes.jsx — Vue « Frise & cartes » du CRM Clients (projet crm-frise-cartes, tâche 1).
//
// En haut : une tuile « Tous » + une tuile par grande étape du parcours (nombre de dossiers, un petit trait de couleur
// par dossier, « X à traiter » ou « rien d'urgent ») ; un clic filtre les cartes, re-clic ou « Tous » = tout.
// En dessous : une carte par dossier en cours, les plus urgentes d'abord (bloqué, en retard, sans date / sans action,
// sans étape en cours, dans les temps) : client, référence · budget, badge, mini-frise, étape · qui doit agir,
// prochaine action, et « Faire le point », « Appeler », « Fiche → ».
//
// AUCUN calcul ici : tout vient de friseCartes.mjs, construit sur les lignes de lignesAvancement (mêmes lignes et mêmes
// filtres que la vue Avancement, passés par CrmV2). Aucune lecture ni écriture en base dans ce composant.
// Tâche 2 : « Faire le point » ouvre SUR PLACE, dans un panneau latéral (PanneauLateral, comme la fiche client), le
// chemin de la mission et son étape en cours (MissionSurPlace, le même composant que la ligne dépliée de l'Avancement)
// avec le formulaire « Faire le point » déjà ouvert (gesteInitial → PanneauEtape). Une seule carte ouverte à la fois.
// Sans étape en cours : le chemin seul et « choisissez une étape », jamais une étape inventée. Les écritures sont
// celles de PanneauEtape (via CrmEtapePanneau), rien d'autre ; après un enregistrement, `onChange` (le même que
// l'Avancement : message + relecture par CrmV2) recharge la vue, le panneau reste ouvert avec le message du panneau.
// « Appeler » : lienTelephone (ficheOffres.mjs), le même service que le bandeau de la fiche client.
// Tâche 3 — téléphone (767 px, même seuil que useIsMobile et la feuille d'Invest) : la frise défile à l'horizontale
// (tuiles de largeur fixe, jamais écrasées), les cartes passent en une colonne, leurs boutons gardent 40 px de haut et
// passent à la ligne ; le panneau « Faire le point » (PanneauLateral, classes inv-fenetre) occupe tout l'écran.
import React, { useMemo, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { BlocCarte } from "../styleRenovation.jsx";
import { basculerDepliee } from "../dossiers/ficheDossierVue";
import { friseCartes, cartesDuGroupe, ouvrirFaireLePoint, infobulleSansNumero } from "./friseCartes";
import MissionSurPlace from "./MissionSurPlace";
import { Vide, PanneauLateral, eur, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const COULEUR_TON = { rouge: ROUGE, orange: ORANGE, gris: GRIS, neutre: BLEU };
const CSS = `
  .crm-frise{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
  .crm-frise-tuile{flex:1 0 132px;min-width:132px;text-align:left;border-radius:12px;padding:9px 11px;cursor:pointer;font-family:inherit;display:grid;gap:3px}
  .crm-cartes{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
  .crm-carte{border-radius:12px;overflow:hidden;display:flex;flex-direction:column;min-width:0}
  .crm-carte-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  @media (max-width:767px){
    .crm-frise{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity;margin:0 -10px;padding:0 10px 6px}
    .crm-frise-tuile{flex:0 0 150px;min-width:150px;scroll-snap-align:start}
    .crm-cartes{grid-template-columns:minmax(0,1fr)}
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

function Tuile({ T, t, active, onClick }) {
  return (
    <button type="button" className="crm-frise-tuile" data-tuile-frise={t.cle} aria-pressed={active} onClick={onClick}
      style={{ border: `${active ? 2 : 1}px solid ${active ? T.accent : T.border}`, background: active ? (T.accentBg || `${BLEU}14`) : (T.card || "transparent"), color: T.text }}>
      <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".05em", textTransform: "uppercase", color: T.textMuted }}>
        {t.numero ? `Étape ${t.numero}` : t.cle === "tous" ? "Toutes les étapes" : "À vérifier"}
      </span>
      <span style={{ fontSize: 13.5, fontWeight: 900 }}>{t.libelle}</span>
      <span style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.1 }}>{t.nombre} <span style={{ fontSize: 11.5, fontWeight: 600, color: T.textMuted }}>dossier{t.nombre > 1 ? "s" : ""}</span></span>
      <span aria-hidden style={{ display: "flex", gap: 2, flexWrap: "wrap", minHeight: 5 }}>
        {t.traits.map((x) => <span key={x.dossierId} style={{ width: 8, height: 4, borderRadius: 2, background: x.ton === "neutre" ? `${GRIS}55` : COULEUR_TON[x.ton] }} />)}
      </span>
      <span style={{ fontSize: 11.5, fontWeight: 800, color: t.aTraiter > 0 ? ROUGE : T.textMuted }}>
        {t.aTraiter > 0 ? `${t.aTraiter} à traiter` : "rien d'urgent"}
      </span>
    </button>
  );
}

function MiniFrise({ carte }) {
  const couleur = (e) => (e.etat === "passee" ? VERT : e.etat === "en_cours" ? (carte.urgence.ton === "neutre" ? BLEU : COULEUR_TON[carte.urgence.ton]) : `${GRIS}40`);
  return (
    <div data-mini-frise="oui" role="img" aria-label={`Grandes étapes : ${carte.miniFrise.map((e) => `${e.libelle} ${e.etat === "passee" ? "passée" : e.etat === "en_cours" ? "en cours" : "à venir"}`).join(", ")}`}
      style={{ display: "flex", gap: 3, alignItems: "center" }}>
      {carte.miniFrise.map((e) => (
        <span key={e.cle} title={e.libelle} data-etat={e.etat} style={{ flex: "1 1 0", height: e.etat === "en_cours" ? 8 : 5, borderRadius: 3, background: couleur(e) }} />
      ))}
    </div>
  );
}

function Carte({ T, c, onClient, onFaireLePoint }) {
  const bord = c.urgence.ton === "neutre" ? T.border : COULEUR_TON[c.urgence.ton];
  return (
    <article className="crm-carte" data-carte-dossier={c.dossierId} data-urgence={c.urgence.cle}
      style={{ border: `1px solid ${T.border}`, borderTop: `4px solid ${bord}`, background: T.card || "transparent" }}>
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
        <MiniFrise carte={c} />
        <div data-etape-carte="oui" style={{ fontSize: 12.5, color: T.textSub, overflowWrap: "anywhere" }}>
          <b style={{ color: c.urgence.cle === "bloque" ? ROUGE : T.text }}>{c.etape}</b>
          {c.quiDoitAgir && <>{" · qui doit agir : "}<b>{c.quiDoitAgir}</b></>}
        </div>
        <div data-action-carte="oui" style={{ fontSize: 12.5, fontWeight: c.action ? 600 : 800, color: c.action ? T.text : ORANGE, overflowWrap: "anywhere" }}>{c.actionLibelle}</div>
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

/**
 * Panneau latéral « Faire le point » d'un dossier : en tête client, référence, « Fiche client → » et « Fermer » ; dessous
 * le chemin de la mission et l'étape ouverte (MissionSurPlace). Le message renvoyé par le panneau d'étape s'affiche ici.
 */
function PanneauPoint({ T, point, enCours, donnees, profil, etape, message, onEtape, onChange, onFiche, onFermer }) {
  return (
    <PanneauLateral T={T} largeur={860} titre={point.client || "Client sans nom"} sousTitre={point.reference ? `Dossier ${point.reference}` : "Dossier sans référence"} onFermer={onFermer}
      actions={<button type="button" className="inv-btn inv-btn-sm" data-fiche-panneau="oui" onClick={onFiche} title="Ouvre la fiche du client, cette mission ouverte d'office">Fiche client →</button>}>
      <div data-panneau-faire-le-point={point.dossierId} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 10, minWidth: 0 }}>
        {message && <div role="status" data-message-point="oui" style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 10, background: T.accentBg || `${BLEU}14`, color: T.text }}>{message}</div>}
        <MissionSurPlace T={T} dossier={{ id: point.dossierId, reference: point.reference, enCours }} etapes={donnees?.etapes || []}
          utilisateurs={donnees?.utilisateurs || []} taches={donnees?.taches || []} profil={profil} etape={etape} onEtape={onEtape} onChange={onChange}
          gesteInitial={point.gesteInitial} />
      </div>
    </PanneauLateral>
  );
}

export default function CrmFriseCartes({ T, lignes, clients = [], aujourdhui, erreur, onClient, donnees = null, profil = null, onChange }) {
  const [groupe, setGroupe] = useState("tous");
  const [point, setPoint] = useState(null);          // dossier ouvert dans le panneau « Faire le point » (une seule carte à la fois)
  const [etapeOuverte, setEtapeOuverte] = useState(null); // étape ouverte sous le chemin (par défaut l'étape en cours)
  const [ouvertures, setOuvertures] = useState(0);   // rejoue l'ouverture du formulaire à chaque clic
  const [message, setMessage] = useState("");        // confirmation renvoyée par le panneau d'étape
  const vue = useMemo(() => friseCartes({ lignes, clients, aujourdhui }), [lignes, clients, aujourdhui]);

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

  const actif = vue.frise.some((t) => t.cle === groupe) ? groupe : "tous";
  const tuileActive = vue.frise.find((t) => t.cle === actif);
  const visibles = cartesDuGroupe(vue.cartes, actif);
  const titre = `${actif === "tous" ? "Tous les dossiers" : tuileActive.libelle} · ${visibles.length} carte${visibles.length > 1 ? "s" : ""}, les plus urgentes d'abord`;
  const legende = [[ROUGE, "bloqué / en retard"], [ORANGE, "sans date ou sans action"], [GRIS, "sans étape en cours (à clore ?)"]];

  return (
    <div data-vue-frise-cartes="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 14 }}>
      <style>{CSS}</style>
      <div className="crm-frise" role="group" aria-label="Grandes étapes du parcours">
        {vue.frise.map((t) => (
          <Tuile key={t.cle} T={T} t={t} active={t.cle === actif} onClick={() => setGroupe(t.cle === actif ? "tous" : t.cle)} />
        ))}
      </div>
      <BlocCarte T={T} titre={titre} icone={LayoutGrid} ton="bleu" padding="12px 14px">
        <div data-legende-frise="oui" style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11.5, color: T.textMuted, marginBottom: 10 }}>
          {legende.map(([c, l]) => <span key={l} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><span style={{ width: 14, height: 4, borderRadius: 2, background: c }} />{l}</span>)}
        </div>
        {visibles.length === 0
          ? <Vide T={T} titre="Aucun dossier" texte={vue.total === 0 ? "Aucun dossier en cours ne correspond aux filtres." : "Aucun dossier en cours à cette étape."} />
          : (
            <div className="crm-cartes" data-cartes-crm="oui">
              {visibles.map((c) => <Carte key={c.dossierId} T={T} c={c} onClient={onClient} onFaireLePoint={faireLePoint} />)}
            </div>
          )}
      </BlocCarte>
      {point && (
        <PanneauPoint T={T} point={point} enCours={lignePoint ? !!lignePoint.enCours : point.enCours} donnees={donnees} profil={profil}
          etape={etapeOuverte} message={message} onEtape={(cle) => setEtapeOuverte((x) => basculerDepliee(x, cle))} onChange={apresEcriture}
          onFiche={() => onClient(point.clientId, point.dossierId)} onFermer={fermer} />
      )}
    </div>
  );
}
