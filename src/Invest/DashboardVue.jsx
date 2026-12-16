import React, { useState } from "react";
import { FONT, RADIUS, SPACING } from "../constants";
import { Icon } from "../ui";
import {
  AlertTriangle, Clock, UserCheck, ShieldCheck, ChevronRight, ChevronDown, ClipboardCheck,
  Sparkles, CheckCircle2, Briefcase, Users, Sun, Filter,
} from "lucide-react";
import { SU, WA, DA } from "./_shared";
import { safeArr, safeDate, priorityComplete } from "./tableauBord.mjs";
import { TuileChiffre, BlocCarte, BandeauAccueil, EtiquetteType } from "./styleRenovation.jsx";
import { couleurDuTon, etiquetteDuType, TEXTE_NON_DISPONIBLE } from "./styleRenovation.mjs";
import {
  etiquetteMain, texteTraites, repartitionParEtape, chargeParPersonne, MAINS,
} from "./dashboardPresentation.mjs";

// ─────────────────────────────────────────────────────────────────────────────
// TABLEAU DE BORD — affichage « style Rénovation » (projet refonte-invest-audit, tâche 2)
//
// Une seule question guide l'écran : « qu'est-ce que je dois faire maintenant ? »
//   1. Un bandeau d'accueil résume la journée en une phrase.
//   2. Quatre tuiles : En retard · Aujourd'hui · Confié à l'équipe · Traité.
//   3. « À traiter maintenant » : deux niveaux d'urgence (en retard ou bloqué,
//      prévu aujourd'hui), le reste replié. Un client = une ligne.
//   4. À droite : priorités du jour, où en sont les dossiers, équipe.
// Rien ici ne calcule : classement, décisions et chiffres viennent de
// tableauBord.mjs, dossiers/pilotage.mjs et dashboardPresentation.mjs.
// ─────────────────────────────────────────────────────────────────────────────

export function levelColor(level, T) {
  return level === "danger" ? DA : level === "warning" ? WA : level === "success" ? SU : T.accent;
}

const TYPE_VERS_ETIQUETTE = { prospect: "prospect", client: "client", bien: "bien", team: "equipe" };

export function TuilesJournee({ T, chiffres, onChoisir }) {
  const traites = texteTraites(chiffres);
  return (
    <div className="dbv-tuiles">
      <TuileChiffre T={T} libelle="En retard" valeur={chiffres.retard} ton="rouge" icone={AlertTriangle} onClick={() => onChoisir?.("retard")} />
      <TuileChiffre T={T} libelle="Aujourd'hui" valeur={chiffres.aujourdhui} ton="orange" icone={Clock} onClick={() => onChoisir?.("aujourdhui")} />
      <TuileChiffre T={T} libelle="Confié à l'équipe" valeur={chiffres.confie} ton="bleu" icone={UserCheck} />
      <TuileChiffre T={T} libelle="Traité aujourd'hui" valeur={traites} ton="vert" icone={ShieldCheck} />
    </div>
  );
}

export function BandeauJournee({ prenom, phrase }) {
  return <BandeauAccueil icone={Sun} titre={prenom ? `Bonjour ${prenom}` : "Bonjour"} sous={phrase} />;
}

function CarteDossier({ item, T, onOpen, onDecide, urgence }) {
  const typeCle = TYPE_VERS_ETIQUETTE[item.type] || "equipe";
  const c = couleurDuTon(etiquetteDuType(typeCle).ton);
  const trait = urgence === "retard" ? DA : urgence === "aujourdhui" ? WA : T.border;
  const alertes = safeArr(item.alerts);
  const main = etiquetteMain(item);
  return (
    <article className="dbv-carte" data-type={typeCle} data-urgence={urgence}
      style={{ background: `${c}12`, border: `1px solid ${c}40`, borderLeft: `5px solid ${trait}`, borderRadius: RADIUS.md }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <EtiquetteType type={typeCle} />
          {main && <span style={{ fontSize: FONT.xs.size, color: T.textSub, border: `1px solid ${T.border}`, borderRadius: RADIUS.pill, padding: "1px 8px", background: T.card }}>{main}</span>}
          {item.readOnly && <span style={{ fontSize: FONT.xs.size, color: WA, fontWeight: 700 }}>lecture seule</span>}
        </div>
        <button type="button" onClick={() => onOpen?.(item)}
          style={{ all: "unset", cursor: "pointer", display: "block", marginTop: 5, color: T.text, fontWeight: 800, fontSize: FONT.base.size, lineHeight: 1.25, overflowWrap: "anywhere" }}>
          {item.label}
        </button>
        {item.subtitle && <div style={{ color: T.textMuted, fontSize: FONT.xs.size + 1, marginTop: 2, overflowWrap: "anywhere" }}>{item.subtitle}</div>}
        <div style={{ marginTop: 6, fontSize: FONT.sm.size + 1, color: T.text, overflowWrap: "anywhere" }}>
          <span style={{ color: T.textMuted }}>Prochaine action : </span><strong>{item.next_action || "à définir"}</strong>
        </div>
        {alertes[0] && (
          <div style={{ marginTop: 3, fontSize: FONT.sm.size, color: levelColor(alertes[0].level, T), fontWeight: 700, overflowWrap: "anywhere" }}>
            {alertes[0].label}{alertes.length > 1 && <span style={{ color: T.textMuted, fontWeight: 600 }}> (+{alertes.length - 1})</span>}
          </div>
        )}
      </div>
      <div className="dbv-carte-droite">
        <div style={{ fontSize: FONT.sm.size, color: T.textMuted, textAlign: "right" }}>
          {item.due_date ? `avant le ${safeDate(item.due_date)}` : "sans échéance"}
        </div>
        <button className="inv-btn inv-btn-gold inv-btn-sm" disabled={item.readOnly} onClick={() => onDecide?.(item)}>
          <Icon as={ClipboardCheck} size={12} />Traiter
        </button>
      </div>
    </article>
  );
}

function GroupeUrgence({ titre, ton, items, urgence, T, onOpen, onDecide, vide }) {
  const c = couleurDuTon(ton);
  return (
    <section style={{ marginBottom: SPACING.lg }} data-groupe={urgence}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: 99, background: c }} />
        <h3 style={{ margin: 0, fontSize: FONT.base.size + 1, fontWeight: 800, color: T.text }}>{titre} <span style={{ color: T.textMuted }}>{items.length}</span></h3>
      </div>
      {items.length === 0
        ? <div style={{ padding: SPACING.md, border: `1px dashed ${T.border}`, borderRadius: RADIUS.md, color: T.textMuted, fontSize: FONT.sm.size + 1 }}><Icon as={CheckCircle2} size={14} style={{ color: SU, marginRight: 6 }} />{vide}</div>
        : <div style={{ display: "grid", gap: 8 }}>{items.map(i => <CarteDossier key={i.key} item={i} urgence={urgence} T={T} onOpen={onOpen} onDecide={onDecide} />)}</div>}
    </section>
  );
}

const FILTRES_TYPE = [
  { key: "all", label: "Tous les types" }, { key: "prospect", label: "Prospects" }, { key: "client", label: "Clients" },
  { key: "bien", label: "Biens" }, { key: "team", label: "Équipe" },
];

/**
 * Bloc « À traiter maintenant » : filtre Tous / Mes dossiers, un seul bouton « Filtres »
 * pour le type, deux niveaux d'urgence, le reste de la semaine replié.
 */
export function BlocATraiter({ T, niveaux, mes, setMes, filtreType, setFiltreType, onOpen, onDecide }) {
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [resteOuvert, setResteOuvert] = useState(false);
  const segment = (actif) => ({
    border: `1px solid ${actif ? T.accent : T.border}`, background: actif ? T.accent : "transparent", color: actif ? (T.onAccent || "#fff") : T.textSub,
    borderRadius: RADIUS.pill, padding: "5px 12px", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer",
  });
  const actions = (
    <>
      <div role="group" aria-label="Dossiers à afficher" style={{ display: "inline-flex", gap: 6 }}>
        <button type="button" className="dbv-segment" style={segment(!mes)} aria-pressed={!mes} onClick={() => setMes(false)}>Tous</button>
        <button type="button" className="dbv-segment" style={segment(mes)} aria-pressed={mes} onClick={() => setMes(true)}>Mes dossiers</button>
      </div>
      <button type="button" className="inv-btn inv-btn-out inv-btn-sm" aria-expanded={filtresOuverts} onClick={() => setFiltresOuverts(o => !o)}>
        <Icon as={Filter} size={12} />Filtres{filtreType !== "all" ? " (1)" : ""}
      </button>
    </>
  );
  return (
    <BlocCarte T={T} titre="À traiter maintenant" icone={AlertTriangle} ton="rouge" actions={actions}>
      {filtresOuverts && (
        <div className="dbv-filtres" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: SPACING.md }}>
          {FILTRES_TYPE.map(f => (
            <button key={f.key} type="button" className="dbv-segment" style={segment(filtreType === f.key)} onClick={() => setFiltreType(f.key)}>{f.label}</button>
          ))}
        </div>
      )}
      <GroupeUrgence titre="En retard ou bloqué" ton="rouge" urgence="retard" items={niveaux.retard} T={T} onOpen={onOpen} onDecide={onDecide} vide="Rien n'est en retard ni bloqué." />
      <GroupeUrgence titre="Prévu aujourd'hui" ton="orange" urgence="aujourdhui" items={niveaux.aujourdhui} T={T} onOpen={onOpen} onDecide={onDecide} vide="Rien d'autre n'est prévu aujourd'hui." />
      {niveaux.reste.length > 0 && (
        <section data-groupe="reste">
          <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setResteOuvert(o => !o)}>
            <Icon as={resteOuvert ? ChevronDown : ChevronRight} size={12} />Le reste de la semaine ({niveaux.reste.length})
          </button>
          {resteOuvert && <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {niveaux.reste.map(i => <CarteDossier key={i.key} item={i} urgence="normal" T={T} onOpen={onOpen} onDecide={onDecide} />)}
          </div>}
        </section>
      )}
    </BlocCarte>
  );
}

export function PrioritesCompact({ routine, setRoutine, responsables, T }) {
  const update = (idx, patch) => setRoutine(prev => {
    const list = [...safeArr(prev.priorities)];
    list[idx] = { ...(list[idx] || {}), ...patch };
    return { ...prev, priorities: list };
  });
  const faites = [0, 1, 2].filter(i => priorityComplete(routine.priorities?.[i] || {})).length;
  return (
    <BlocCarte T={T} titre="Mes priorités du jour" icone={Sparkles} ton="violet"
      actions={<span style={{ fontSize: FONT.xs.size + 1, color: faites === 3 ? SU : T.textMuted, fontWeight: 800 }}>{faites}/3 définies</span>}>
      <div style={{ display: "grid", gap: 10 }}>
        {[0, 1, 2].map(idx => {
          const p = routine.priorities?.[idx] || {};
          return (
            <div key={idx} style={{ display: "grid", gap: 6, paddingTop: idx ? 10 : 0, borderTop: idx ? `1px solid ${T.border}` : "none" }}>
              <input className="inv-inp" placeholder={`Priorité ${idx + 1}`} value={p.title || ""}
                onChange={e => update(idx, { title: e.target.value })} style={{ width: "100%", textAlign: "left", fontWeight: 700 }} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <select className="inv-sel" value={p.responsable || ""} onChange={e => update(idx, { responsable: e.target.value })}>
                  <option value="">Responsable</option>
                  {safeArr(responsables).map(r => <option key={r}>{r}</option>)}
                </select>
                <input className="inv-inp" type="date" value={p.due_date || ""} onChange={e => update(idx, { due_date: e.target.value })} />
              </div>
              {p.title && (
                <input className="inv-inp" placeholder="Objectif précis (facultatif)" value={p.comment || ""}
                  onChange={e => update(idx, { comment: e.target.value })} style={{ width: "100%", textAlign: "left" }} />
              )}
            </div>
          );
        })}
      </div>
    </BlocCarte>
  );
}

/** « Où en sont les dossiers » : qui a la main et avancement par étape. Aucune ligne par client (déjà dans « À traiter »). */
export function AvancementDossiers({ data, T }) {
  if (data.avancementInconnu) {
    return (
      <BlocCarte T={T} titre="Où en sont les dossiers" icone={Briefcase} ton="bleu">
        <div style={{ color: T.textMuted, fontStyle: "italic", fontWeight: 700 }}>{TEXTE_NON_DISPONIBLE} : les Dossiers Invest n'ont pas pu être chargés.</div>
      </BlocCarte>
    );
  }
  const balles = (data.suiviInvest || {}).balles || {};
  const etapes = repartitionParEtape(data.pilotages);
  const max = Math.max(1, ...etapes.map(e => e.n));
  return (
    <BlocCarte T={T} titre="Où en sont les dossiers" icone={Briefcase} ton="bleu"
      actions={<span style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, fontWeight: 700 }}>{safeArr(data.pilotages).length} en cours</span>}>
      <div style={{ fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 }}>Qui a la main</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: SPACING.md }}>
        {Object.keys(MAINS).map(k => (
          <span key={k} data-main={k} style={{ border: `1px solid ${T.border}`, background: T.input, borderRadius: RADIUS.pill, padding: "3px 10px", fontSize: FONT.sm.size, color: T.textSub }}>
            {MAINS[k]} <strong style={{ color: T.text }}>{balles[k] || 0}</strong>
          </span>
        ))}
      </div>
      <div style={{ fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 }}>Avancement par étape</div>
      {etapes.length === 0
        ? <div style={{ color: T.textMuted }}>Aucun Dossier Invest en cours.</div>
        : <div style={{ display: "grid", gap: 7 }}>
          {etapes.map(e => (
            <div key={e.cle} data-etape={e.cle}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: FONT.sm.size, color: T.textSub }}>
                <span style={{ overflowWrap: "anywhere" }}>{e.libelle}</span><strong style={{ color: T.text }}>{e.n}</strong>
              </div>
              <div style={{ height: 6, borderRadius: 99, background: T.input, marginTop: 3 }}>
                <div style={{ width: `${Math.round((e.n / max) * 100)}%`, height: "100%", borderRadius: 99, background: couleurDuTon("bleu") }} />
              </div>
            </div>
          ))}
        </div>}
    </BlocCarte>
  );
}

/** Équipe : charge par personne (dossiers ouverts dont elle a la main), retards en rouge. */
export function EquipeCharge({ dossiers, responsables, T, onVoir }) {
  const lignes = chargeParPersonne(dossiers, responsables);
  const max = Math.max(1, ...lignes.map(l => l.total));
  return (
    <BlocCarte T={T} titre="Équipe" icone={Users} ton="gris">
      {lignes.length === 0
        ? <div style={{ color: T.textMuted }}>Aucun dossier ouvert.</div>
        : <div style={{ display: "grid", gap: 8 }}>
          {lignes.map(l => (
            <div key={l.nom} data-personne={l.nom}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: FONT.sm.size + 1 }}>
                <strong style={{ color: T.text, overflowWrap: "anywhere" }}>{l.nom}</strong>
                <span style={{ color: T.textSub }}>{l.total} dossier{l.total > 1 ? "s" : ""}{l.retard > 0 && <span style={{ color: DA, fontWeight: 800 }}> · {l.retard} urgent{l.retard > 1 ? "s" : ""}</span>}</span>
              </div>
              <div style={{ height: 6, borderRadius: 99, background: T.input, marginTop: 3 }}>
                <div style={{ width: `${Math.round((l.total / max) * 100)}%`, height: "100%", borderRadius: 99, background: l.retard ? DA : couleurDuTon("gris") }} />
              </div>
            </div>
          ))}
        </div>}
    </BlocCarte>
  );
}

export const DASHBOARD_VUE_CSS = `
.dbv-tuiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:14px 0}
.dbv-corps{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:16px;align-items:start}
.dbv-droite{display:grid;gap:16px}
.dbv-carte{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:center;padding:10px 14px}
.dbv-carte-droite{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
@media(max-width:1180px){.dbv-corps{grid-template-columns:1fr}}
@media(max-width:900px){
  .dbv-tuiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}
  .dbv-tuiles > div{padding:10px 12px!important;gap:8px!important}
  .dbv-tuiles > div > div:first-child:not(:last-child){display:none!important}
  .dbv-carte{grid-template-columns:1fr;gap:8px}
  .dbv-carte-droite{flex-direction:row;justify-content:space-between;align-items:center}
}
@media(max-width:767px){.dbv-segment{min-height:40px}}
`;
