// src/Invest/crm/CrmBarreOutils.jsx — Barre d'outils unique du CRM Clients (projet refonte-invest-audit, tâche 8).
//
// Une seule barre : les trois vues (avec, sur « Actions & planning », le nombre d'actions en retard),
// la recherche, « Mes dossiers » et les quatre filtres principaux en petits boutons (Conseiller, Étape,
// Budget, Alertes). Les autres listes sont rangées derrière un bouton « Filtres », dans un panneau
// qui défile (jamais plus de la moitié de l'écran sur téléphone). Rien ne calcule ici : l'état vit dans CrmV2.
import React, { useState } from "react";
import { Filter, X } from "lucide-react";
import { Icon } from "../../ui";
import { RADIUS } from "../../constants";
import { BlocCarte } from "../styleRenovation.jsx";
import { ETAPES_PARCOURS } from "../dossiers/parcours";
import { STATUTS_PROJET, FILTRES_ALERTE, ALERTES_SYNTHESE, SEUIL_INACTIVITE_DEFAUT } from "./avancementVue";
import { COLONNES_OPTIONNELLES, TRANCHES_BUDGET, nombreFiltresRanges } from "./crmPresentation.mjs";

const SEUILS = [[14, "14 jours"], [SEUIL_INACTIVITE_DEFAUT, `${SEUIL_INACTIVITE_DEFAUT} jours`], [30, "30 jours"], [60, "60 jours"]];

export const CSS_BARRE = `
  .crm-barre{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .crm-barre-vues{display:flex;gap:6px;flex-wrap:wrap}
  .crm-mini{font-size:12px !important;padding:4px 8px !important;max-width:160px;min-width:0}
  .crm-panneau{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 14px;margin-top:10px;padding-top:10px;border-top:1px solid var(--crm-bord);max-height:min(45vh,360px);overflow-y:auto}
  .crm-panneau label{display:grid;gap:3px;font-size:11.5px;font-weight:700;color:var(--crm-doux);min-width:0}
  .crm-panneau .inv-sel{width:100%;font-size:12.5px}
  .crm-case{display:flex !important;grid-auto-flow:column;align-items:center;gap:6px !important;font-weight:600 !important}
  @media (max-width:700px){
    .crm-barre-vues{width:100%;flex-wrap:nowrap;overflow-x:auto}
    .crm-barre-vues button{flex:0 0 auto}
    .crm-recherche{flex:1 1 100% !important;max-width:none !important}
    .crm-mini{flex:1 1 calc(50% - 8px);max-width:none}
    .crm-panneau{grid-template-columns:1fr 1fr;max-height:40vh}
  }
`;

export default function CrmBarreOutils({ T, vues, vue, onVue, compteurs = {}, filtres, maj, setFiltres, mes, setMes, conseillers, statuts, colonnes, setColonnes, seuil, setSeuil,
  planning = null, nombre, onReinit, filtresActifs }) {
  const [ouvert, setOuvert] = useState(false);
  const enPlanning = vue === "planning";
  // « Archives » (tâche 4, crm-frise-4-phases) a ses propres filtres (motif, année) : la barre n'y montre que les vues.
  const enArchive = vue === "archive";
  const nbRanges = nombreFiltresRanges(vue, { ...(enPlanning ? planning?.filtres : filtres), seuil }, colonnes, SEUIL_INACTIVITE_DEFAUT);
  const segment = (actif) => ({
    border: `1px solid ${actif ? T.accent : T.border}`, background: actif ? T.accent : "transparent", color: actif ? (T.onAccent || "#fff") : T.textSub,
    borderRadius: RADIUS.pill, padding: "5px 13px", fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap",
  });
  const petit = (valeur) => ({ borderColor: valeur ? T.accent : undefined, fontWeight: valeur ? 800 : 500 });
  const alertes = vue === "synthese" ? ALERTES_SYNTHESE : FILTRES_ALERTE;

  return (
    <BlocCarte T={T} titre="Vues et filtres" icone={Filter} ton="bleu" padding="12px 14px">
      <div className="crm-barre" data-barre-outils="crm">
        <div className="crm-barre-vues" role="tablist" aria-label="Vues du CRM">
          {vues.map((v) => (
            <button key={v.cle} type="button" role="tab" aria-selected={v.cle === vue} style={segment(v.cle === vue)} onClick={() => onVue(v.cle)}>
              {v.libelle}
              {compteurs[v.cle] != null && (
                <span data-compteur-onglet={v.cle} style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 800, padding: "1px 7px", borderRadius: RADIUS.pill,
                  background: v.cle === vue ? "rgba(255,255,255,0.25)" : (compteurs[v.cle] > 0 ? "#dc262622" : T.border), color: v.cle === vue ? "inherit" : (compteurs[v.cle] > 0 ? "#dc2626" : T.textMuted) }}>
                  {compteurs[v.cle]}
                </span>
              )}
            </button>
          ))}
        </div>

        {!enPlanning && !enArchive && (
          <>
            <input className="inv-inp crm-recherche" style={{ textAlign: "left", minWidth: 180, flex: "1 1 200px", maxWidth: 300 }}
              placeholder={vue === "synthese" ? "Rechercher un client…" : "Rechercher un client ou un dossier…"} value={filtres.q} onChange={maj("q")} aria-label="Rechercher" />
            <button type="button" className={`inv-btn inv-btn-sm ${mes ? "inv-btn-gold" : ""}`} onClick={() => setMes((v) => !v)} aria-pressed={mes}>Mes dossiers</button>
            <select className="inv-sel crm-mini" style={petit(filtres.conseiller)} value={filtres.conseiller} onChange={maj("conseiller")} aria-label="Conseiller">
              <option value="">Conseiller</option>{conseillers.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select className="inv-sel crm-mini" style={petit(filtres.etape)} value={filtres.etape} onChange={maj("etape")} aria-label="Étape actuelle">
              <option value="">Étape</option>{ETAPES_PARCOURS.map((e) => <option key={e.cle} value={e.cle}>{e.numero}. {e.libelle}</option>)}
            </select>
            <select className="inv-sel crm-mini" style={petit(filtres.tranche)} value={filtres.tranche} onChange={maj("tranche")} aria-label="Budget">
              {TRANCHES_BUDGET.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select className="inv-sel crm-mini" style={petit(filtres.alerte)} value={filtres.alerte} onChange={maj("alerte")} aria-label="Alertes">
              <option value="">Alertes</option>{Object.entries(alertes).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </>
        )}
        {enPlanning && planning && (
          <select className="inv-sel crm-mini" style={petit(planning.filtres.conseiller)} value={planning.filtres.conseiller} onChange={planning.maj("conseiller")} aria-label="Collaborateur">
            <option value="">Collaborateur</option>{planning.options.conseillers.map((c) => <option key={c}>{c}</option>)}
          </select>
        )}

        {!enArchive && <button type="button" className="inv-btn inv-btn-out inv-btn-sm" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
          <Icon as={Filter} size={12} />Filtres{nbRanges ? ` (${nbRanges})` : ""}
        </button>}
        {filtresActifs && !enArchive && <button type="button" className="inv-btn inv-btn-sm" onClick={onReinit}><Icon as={X} size={12} />Réinitialiser</button>}
        <span style={{ marginLeft: "auto", fontSize: 12.5, color: T.textMuted }}>{nombre}</span>
      </div>

      {ouvert && !enArchive && (
        <div className="crm-panneau" data-panneau-filtres="oui">
          {vue === "synthese" && (
            <>
              <label>Statut du client
                <select className="inv-sel" value={filtres.statutClient} onChange={maj("statutClient")} aria-label="Statut du client">
                  <option value="">Tous statuts</option>{statuts.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <label>Recherche active
                <select className="inv-sel" value={filtres.recherche} onChange={maj("recherche")} aria-label="Recherche active">
                  <option value="">Toutes</option><option value="active">Recherche active</option><option value="non_active">Pas en recherche</option>
                </select>
              </label>
            </>
          )}
          {vue === "avancement" && (
            <>
              <label>Statut du projet
                <select className="inv-sel" value={filtres.statutProjet} onChange={maj("statutProjet")} aria-label="Statut du projet">
                  <option value="">Projets en cours</option>{Object.entries(STATUTS_PROJET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label className="crm-case"><input type="checkbox" checked={filtres.termines} onChange={(e) => setFiltres((f) => ({ ...f, termines: e.target.checked }))} />Inclure les projets clos</label>
            </>
          )}
          {!enPlanning && (
            <label title="Au-delà, un dossier est signalé « sans activité récente »">Inactif après
              <select className="inv-sel" value={seuil} onChange={(e) => setSeuil(Number(e.target.value))} aria-label="Seuil d'inactivité">{SEUILS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
          )}
          {vue === "synthese" && COLONNES_OPTIONNELLES.map((c) => (
            <label key={c.cle} className="crm-case"><input type="checkbox" checked={colonnes[c.cle] === true} onChange={(e) => setColonnes((x) => ({ ...x, [c.cle]: e.target.checked }))} />Afficher la colonne « {c.libelle} »</label>
          ))}
          {enPlanning && planning && (
            <>
              <label>Mission
                <select className="inv-sel" value={planning.filtres.dossierId} onChange={planning.maj("dossierId")} aria-label="Mission">
                  <option value="">Toutes les missions</option>{planning.options.missions.map((d) => <option key={d.id} value={d.id}>{d.reference}</option>)}<option value="sans">Hors mission</option>
                </select>
              </label>
              <label>Client
                <select className="inv-sel" value={planning.filtres.clientId} onChange={planning.maj("clientId")} aria-label="Client">
                  <option value="">Tous les clients</option>{planning.options.clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                </select>
              </label>
            </>
          )}
        </div>
      )}
    </BlocCarte>
  );
}
