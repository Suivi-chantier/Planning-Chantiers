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
// Tâche 1 : « Faire le point » ouvre la fiche client, cette mission dépliée d'office (comme « Ouvrir la fiche client »
// de l'Avancement) ; la tâche 2 l'ouvrira sur place.
import React, { useMemo, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { BlocCarte } from "../styleRenovation.jsx";
import { friseCartes, cartesDuGroupe } from "./friseCartes";
import { Vide, eur, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const COULEUR_TON = { rouge: ROUGE, orange: ORANGE, gris: GRIS, neutre: BLEU };
const CSS = `
  .crm-frise{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
  .crm-frise-tuile{flex:1 0 132px;min-width:132px;text-align:left;border-radius:12px;padding:9px 11px;cursor:pointer;font-family:inherit;display:grid;gap:3px}
  .crm-cartes{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
  .crm-carte{border-radius:12px;overflow:hidden;display:flex;flex-direction:column;min-width:0}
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
      <div style={{ padding: "10px 12px", display: "grid", gap: 7, flex: 1 }}>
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
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", borderTop: `1px solid ${T.rowBorder || T.border}` }}>
        <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-faire-le-point-carte="oui" onClick={() => onFaireLePoint(c.clientId, c.dossierId)}
          title="Ouvre la fiche du client, cette mission ouverte d'office">Faire le point</button>
        {c.appel
          ? <a className="inv-btn inv-btn-sm" href={c.appel} data-appeler-carte="oui">Appeler</a>
          : <button type="button" className="inv-btn inv-btn-sm" disabled data-appeler-carte="sans-numero">{c.telephoneLibelle}</button>}
        <button type="button" className="inv-btn inv-btn-sm" data-fiche-carte="oui" onClick={() => onClient(c.clientId, c.dossierId)}
          style={{ marginLeft: "auto" }} title="Ouvre la fiche du client, cette mission ouverte d'office">Fiche →</button>
      </div>
    </article>
  );
}

export default function CrmFriseCartes({ T, lignes, clients = [], aujourdhui, erreur, onClient, onFaireLePoint = onClient }) {
  const [groupe, setGroupe] = useState("tous");
  const vue = useMemo(() => friseCartes({ lignes, clients, aujourdhui }), [lignes, clients, aujourdhui]);
  if (erreur) return <Vide T={T} titre="Frise & cartes indisponible" texte={`Les dossiers ou leurs étapes n'ont pas pu être lus (${erreur}). Réessayez avec « Actualiser ».`} />;

  const actif = vue.frise.some((t) => t.cle === groupe) ? groupe : "tous";
  const tuileActive = vue.frise.find((t) => t.cle === actif);
  const visibles = cartesDuGroupe(vue.cartes, actif);
  const titre = `${actif === "tous" ? "Tous les dossiers" : tuileActive.libelle} · ${visibles.length} carte${visibles.length > 1 ? "s" : ""}, les plus urgentes d'abord`;
  const legende = [[ROUGE, "bloqué / en retard"], [ORANGE, "sans date ou sans action"], [GRIS, "sans étape en cours (à clore ?)"]];

  return (
    <div data-vue-frise-cartes="oui" style={{ display: "grid", gap: 14 }}>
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
              {visibles.map((c) => <Carte key={c.dossierId} T={T} c={c} onClient={onClient} onFaireLePoint={onFaireLePoint} />)}
            </div>
          )}
      </BlocCarte>
    </div>
  );
}
