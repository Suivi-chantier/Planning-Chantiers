// MAQUETTES du Tableau de bord Invest — exemple, données fictives.
// Remplace l'affichage du tableau de bord quand l'adresse contient ?v=A ou ?v=B.
import React, { useState } from "react";
import Original from "/src/Invest/Dashboard.jsx?orig";
import {
  AlertTriangle, Clock, UserCheck, ShieldCheck, Phone, Briefcase, Home, Users, RefreshCw, Download,
  ChevronRight, ChevronDown, Check, Sparkles, LayoutGrid, ListChecks, CalendarDays, X, Plus, Filter,
  Building2, Hourglass, CircleDot, ArrowRight,
} from "lucide-react";

const P = new URLSearchParams(location.search);
const V = P.get("v");
const VOLET = P.get("volet");

const RED = "#dc2626", ORANGE = "#d97706", BLUE = "#2563eb", GREEN = "#16a34a", VIOLET = "#7c3aed";
const TYPE = {
  client: { label: "Client", icon: Briefcase, color: BLUE },
  bien: { label: "Bien", icon: Home, color: GREEN },
  prospect: { label: "Prospect", icon: Phone, color: VIOLET },
  team: { label: "Équipe", icon: Users, color: "#64748b" },
};

// ── Données fictives (mêmes dossiers que la capture « avant ») ──
const RETARD = [
  { type: "client", nom: "Julien Exemple-Martin", ref: "INV-2026-014 · Financement", pourquoi: "Échéance dépassée de 3 jours", action: "Relancer la banque pour l'accord de principe", balle: "Banque Exemple", qui: "Matthieu", quand: "29 nov." },
  { type: "client", nom: "Karim Démo-Lefèvre", ref: "INV-2026-019 · Collecte", pourquoi: "Bloqué depuis 9 jours : avis d'imposition manquant", action: "Relancer le client pour l'avis d'imposition", balle: "Client", qui: "Matthieu", quand: "28 nov." },
  { type: "bien", nom: "9 impasse Fictive · Port-Démo", ref: "Proposé à client · 310 000 €", pourquoi: "Relance dépassée", action: "Obtenir la réponse du client sur la proposition", qui: "Matthieu", quand: "1 déc." },
  { type: "prospect", nom: "Hugo Exemple-Blanc", ref: "Relance · 120 000 €", pourquoi: "Sans contact depuis 15 jours", action: "Relance mail", qui: "Matthieu", quand: "27 nov." },
  { type: "team", nom: "Préparer la réunion partenaires banques", ref: "Tâche d'équipe", pourquoi: "Échéance dépassée", action: "Préparer la réunion", qui: "Tom", quand: "1 déc." },
];
const JOUR = [
  { type: "client", nom: "Nicolas Exemple-Petit", ref: "INV-2026-023 · Stratégie", pourquoi: "Échéance aujourd'hui", action: "Présenter la stratégie au client", balle: "Profero", qui: "Matthieu", quand: "Aujourd'hui" },
  { type: "bien", nom: "12 rue Fictive · Ville-Exemple", ref: "Offre à faire · 185 000 €", pourquoi: "Offre à envoyer", action: "Envoyer l'offre au vendeur", qui: "Matthieu", quand: "Aujourd'hui" },
  { type: "bien", nom: "4 avenue Démo · Bourg-Test", ref: "À analyser · 142 000 €", pourquoi: "Nouveau bien sans échéance", action: "Lancer l'analyse de rentabilité", qui: "Matthieu", quand: "Aujourd'hui" },
  { type: "prospect", nom: "Émilie Test-Girard", ref: "Prospect chaud · 82/100", pourquoi: "Prospect chaud sans prochaine action", action: "Appeler pour fixer un rendez-vous", qui: "Matthieu", quand: "Aujourd'hui" },
  { type: "client", nom: "Laura Fictif-Roux", ref: "INV-2026-025 · Analyse", pourquoi: "Aucune prochaine action alors que Profero a la main", action: "Définir la prochaine action de l'analyse", balle: "Profero", qui: "Tom", quand: "Aujourd'hui" },
];
const DELEGUE = 8, A_VENIR = 5;
const ETAPES = [["Collecte", 1], ["Analyse", 1], ["Stratégie", 1], ["Recherche", 1], ["Financement", 1], ["Acquisition", 1]];
const BALLES = [["Profero", 3, "#b8872c"], ["Client", 1, VIOLET], ["Banque", 1, BLUE], ["Notaire", 1, "#0891b2"]];
const EQUIPE = [["Matthieu", 7, 4], ["Tom", 3, 1], ["Camille", 2, 0]];

const Ic = ({ as: C, size = 14, color, style }) => <C size={size} strokeWidth={2} color={color} style={{ flexShrink: 0, ...style }} />;

function Bandeau() {
  return <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#78350f", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
    MAQUETTE {V === "A" ? "1 — Invest épuré" : "2 — Inspirée du tableau de bord Rénovation"} · exemple, données fictives (ce n'est pas l'application en service)
  </div>;
}

// ═════════════════════════════════ PROPOSITION A ═════════════════════════════════
function TypeTag({ type }) {
  const t = TYPE[type];
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: t.color, background: t.color + "14", borderRadius: 6, padding: "2px 7px" }}><Ic as={t.icon} size={11} />{t.label}</span>;
}
function LigneA({ d, niveau, T, onTraiter }) {
  const c = niveau === "retard" ? RED : ORANGE;
  return <div className="mA-ligne" style={{ borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", minWidth: 0 }}>
      <span style={{ width: 8, height: 8, borderRadius: 99, background: c, marginTop: 7, flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span style={{ fontWeight: 700, fontSize: 15, color: T.text }}>{d.nom}</span><TypeTag type={d.type} /></div>
        <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 2 }}>{d.ref}</div>
      </div>
    </div>
    <div style={{ fontSize: 13.5, color: c, fontWeight: 600 }}>{d.pourquoi}</div>
    <div style={{ fontSize: 13.5, color: T.text }}>{d.action}{d.balle && <div style={{ marginTop: 4 }}><span style={{ fontSize: 11.5, color: T.textSub, background: T.input, border: `1px solid ${T.border}`, borderRadius: 99, padding: "1px 8px" }}>la main : {d.balle}</span></div>}</div>
    <div style={{ fontSize: 13, color: T.textSub }}><div style={{ fontWeight: 700, color: T.text }}>{d.qui}</div><div style={{ color: niveau === "retard" ? RED : T.textSub }}>{d.quand}</div></div>
    <div style={{ textAlign: "right" }}><button className="inv-btn inv-btn-gold inv-btn-sm" onClick={onTraiter}>Traiter<Ic as={ChevronRight} size={13} /></button></div>
  </div>;
}
function GroupeA({ titre, sous, items, niveau, T, onTraiter }) {
  const c = niveau === "retard" ? RED : ORANGE;
  return <section style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, overflow: "hidden", marginBottom: 16, boxShadow: T.shadowSm }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: `1px solid ${T.border}`, background: c + "0d" }}>
      <Ic as={niveau === "retard" ? AlertTriangle : Clock} size={16} color={c} />
      <span style={{ fontWeight: 800, color: T.text, fontSize: 15 }}>{titre}</span>
      <span style={{ background: c, color: "#fff", borderRadius: 99, fontSize: 12, fontWeight: 800, padding: "1px 9px" }}>{items.length}</span>
      <span style={{ color: T.textMuted, fontSize: 12.5 }}>{sous}</span>
    </div>
    <div className="mA-entete" style={{ color: T.textMuted, borderBottom: `1px solid ${T.border}` }}><span>Dossier</span><span>Pourquoi</span><span>Prochaine action</span><span>Qui · quand</span><span /></div>
    {items.map(d => <LigneA key={d.nom} d={d} niveau={niveau} T={T} onTraiter={() => onTraiter(d)} />)}
  </section>;
}
function CarteA({ titre, icon, children, T, action }) {
  return <section style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 16, marginBottom: 16, boxShadow: T.shadowSm }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}><div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, color: T.text }}><Ic as={icon} size={15} color={T.accent} />{titre}</div>{action}</div>
    {children}
  </section>;
}
function VoletA({ d, T, onClose }) {
  const choix = ["Fait", "Relancé, j'attends", "Reporter", "Confier à quelqu'un", "Bloqué", "Abandonner"];
  return <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", display: "flex", justifyContent: "flex-end", zIndex: 90 }}>
    <aside style={{ width: "min(480px,100%)", height: "100%", background: T.card, padding: 24, overflowY: "auto", fontFamily: "Inter, sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div><TypeTag type={d.type} /><div style={{ fontSize: 22, fontWeight: 800, color: T.text, marginTop: 8 }}>{d.nom}</div><div style={{ color: T.textMuted, fontSize: 13 }}>{d.ref}</div></div>
        <button className="inv-btn inv-btn-out inv-btn-sm" onClick={onClose}><Ic as={X} size={13} /></button>
      </div>
      <div style={{ marginTop: 18, padding: 12, borderRadius: 10, background: RED + "0f", border: `1px solid ${RED}33`, color: RED, fontWeight: 600, fontSize: 14 }}>{d.pourquoi}</div>
      <div style={{ marginTop: 20, fontWeight: 800, color: T.text }}>Qu'est-ce qui a été fait ?</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
        {choix.map((c, i) => <button key={c} style={{ fontFamily: "inherit", fontSize: 14, fontWeight: 600, padding: "12px 10px", borderRadius: 10, cursor: "pointer", border: `1.5px solid ${i === 1 ? T.accent : T.border}`, background: i === 1 ? T.accentBg : T.card, color: i === 1 ? T.accent : T.text }}>{c}</button>)}
      </div>
      <div style={{ marginTop: 20, fontWeight: 800, color: T.text }}>Et ensuite ?</div>
      <div style={{ display: "grid", gap: 10, marginTop: 10, fontSize: 14 }}>
        {[["Prochaine action", "Rappeler la banque si pas de réponse"], ["Qui", "Matthieu"], ["Pour quand", "vendredi 4 décembre"]].map(([l, v]) => <label key={l} style={{ display: "grid", gap: 4 }}><span style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{l}</span><div style={{ border: `1.5px solid ${T.inputBorder}`, borderRadius: 8, padding: "9px 11px", color: T.text, background: T.input }}>{v}</div></label>)}
        <label style={{ display: "grid", gap: 4 }}><span style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>Note (facultative)</span><div style={{ border: `1.5px solid ${T.inputBorder}`, borderRadius: 8, padding: "9px 11px", color: T.textMuted, minHeight: 60, background: T.input }}>Ajouter un détail si utile…</div></label>
      </div>
      <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 10 }}>Tout est pré-rempli : un clic sur « Enregistrer » suffit dans la plupart des cas. La note ne devient obligatoire que pour « Abandonner ».</div>
      <button className="inv-btn inv-btn-gold" style={{ width: "100%", marginTop: 16, justifyContent: "center", padding: "12px" }}><Ic as={Check} size={15} />Enregistrer</button>
    </aside>
  </div>;
}
function PropositionA({ T }) {
  const [vue, setVue] = useState("pilotage");
  const [volet, setVolet] = useState(VOLET ? RETARD[0] : null);
  return <div className="mA" style={{ padding: "28px 32px", maxWidth: 1500, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Tableau de bord</div><div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>Mercredi 2 décembre · 10 dossiers demandent votre attention</div></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <div className="mA-seg" style={{ background: T.input, border: `1px solid ${T.border}` }}>{[["pilotage", "Pilotage"], ["metier", "Vue métier"], ["equipe", "Équipe"]].map(([k, l]) => <button key={k} onClick={() => setVue(k)} style={{ background: vue === k ? T.card : "transparent", color: vue === k ? T.text : T.textSub, boxShadow: vue === k ? T.shadowSm : "none" }}>{l}</button>)}</div>
        <button className="inv-btn inv-btn-out inv-btn-sm mA-desk" title="Actualiser"><Ic as={RefreshCw} size={13} /></button>
        <button className="inv-btn inv-btn-out inv-btn-sm mA-desk"><Ic as={Download} size={13} />Plan du jour</button>
      </div>
    </div>
    <div className="mA-compteurs">
      {[["À traiter", 10, RED, AlertTriangle, "5 en retard · 5 aujourd'hui", true], ["Confié à d'autres", DELEGUE, BLUE, UserCheck, "en attente de retour"], ["À venir", A_VENIR, T.textSub, CalendarDays, "dans les 7 jours"], ["Traité aujourd'hui", 0, GREEN, ShieldCheck, "sur 10"]].map(([l, n, c, ic, s, actif]) =>
        <div key={l} style={{ background: T.card, border: `1.5px solid ${actif ? c : T.border}`, borderRadius: 14, padding: "14px 16px", boxShadow: T.shadowSm }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: actif ? c : T.textSub, fontWeight: 700, fontSize: 13.5 }}><Ic as={ic} size={15} />{l}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}><span style={{ fontSize: 30, fontWeight: 800, color: n ? c : T.textMuted, lineHeight: 1 }}>{n}</span><span style={{ fontSize: 12.5, color: T.textMuted }}>{s}</span></div>
        </div>)}
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, margin: "18px 0 14px", flexWrap: "wrap" }}>
      <div className="mA-seg mA-desk-flex" style={{ background: T.input, border: `1px solid ${T.border}` }}>{["Tous", "Clients", "Biens", "Prospects", "Équipe"].map((l, i) => <button key={l} style={{ background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}>{l}</button>)}</div>
      <button className="inv-btn inv-btn-out inv-btn-sm mA-mob"><Ic as={Filter} size={13} />Tous les dossiers</button>
      <label style={{ display: "flex", alignItems: "center", gap: 8, color: T.textSub, fontSize: 13.5, fontWeight: 600 }}><span style={{ width: 34, height: 20, borderRadius: 99, background: T.border, position: "relative", display: "inline-block" }}><span style={{ position: "absolute", left: 2, top: 2, width: 16, height: 16, borderRadius: 99, background: "#fff" }} /></span>Seulement mes dossiers</label>
    </div>
    <div className="mA-corps">
      <div>
        <GroupeA titre="En retard ou bloqué" sous="à régler en premier" items={RETARD} niveau="retard" T={T} onTraiter={setVolet} />
        <GroupeA titre="Prévu aujourd'hui" sous="à faire dans la journée" items={JOUR} niveau="jour" T={T} onTraiter={setVolet} />
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={ChevronRight} size={13} />Voir les 5 dossiers à venir cette semaine</button>
      </div>
      <aside>
        <CarteA titre="Mes 3 priorités du jour" icon={Sparkles} T={T} action={<span style={{ fontSize: 12.5, color: T.textMuted }}>1 / 3</span>}>
          {[["Boucler l'offre rue Fictive", true], ["", false], ["", false]].map(([t, ok], i) => <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: i ? `1px solid ${T.border}` : "none" }}>
            <span style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${t ? T.accent : T.border}`, display: "flex", alignItems: "center", justifyContent: "center" }} />
            {t ? <span style={{ color: T.text, fontWeight: 600, fontSize: 14 }}>{t}<span style={{ color: T.textMuted, fontWeight: 400, fontSize: 12.5 }}> · Matthieu · aujourd'hui</span></span> : <span style={{ color: T.textMuted, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}><Ic as={Plus} size={13} />Ajouter une priorité</span>}
          </div>)}
        </CarteA>
        <CarteA titre="Dossiers Invest en cours" icon={Briefcase} T={T} action={<span style={{ fontSize: 22, fontWeight: 800, color: T.text }}>6</span>}>
          <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5, marginBottom: 8 }}>Qui a la main</div>
          <div style={{ display: "flex", height: 10, borderRadius: 99, overflow: "hidden", marginBottom: 8 }}>{BALLES.map(([l, n, c]) => <span key={l} style={{ flex: n, background: c }} />)}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: 13, color: T.textSub, marginBottom: 16 }}>{BALLES.map(([l, n, c]) => <span key={l} style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 99, background: c }} />{l} <strong style={{ color: T.text }}>{n}</strong></span>)}</div>
          <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5, marginBottom: 6 }}>Par étape</div>
          {ETAPES.map(([l, n]) => <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13.5, color: T.textSub, borderTop: `1px solid ${T.border}` }}><span>{l}</span><strong style={{ color: T.text }}>{n}</strong></div>)}
          <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 10 }}>Les dossiers qui demandent une action sont déjà dans la liste à gauche : ils ne sont pas répétés ici.</div>
        </CarteA>
      </aside>
    </div>
    {volet && <VoletA d={volet} T={T} onClose={() => setVolet(null)} />}
    <style>{`
      .mA-seg{display:inline-flex;padding:3px;border-radius:10px;gap:2px}
      .mA-seg button{font-family:inherit;font-size:13.5px;font-weight:600;border:none;border-radius:8px;padding:6px 14px;cursor:pointer}
      .mA-compteurs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      .mA-corps{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}
      .mA-entete{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1.6fr) minmax(0,2fr) 110px 100px;gap:16px;padding:8px 16px;font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.5px}
      .mA-ligne{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1.6fr) minmax(0,2fr) 110px 100px;gap:16px;padding:14px 16px;align-items:center}
      .mA-ligne:nth-child(odd){background:rgba(15,23,42,.025)}
      .mA-ligne:hover{background:rgba(184,135,44,.07)}
      .mA-mob{display:none!important}
      @media(max-width:1180px){.mA-corps{grid-template-columns:1fr}}
      @media(max-width:900px){
        .mA{padding:16px!important}
        .mA-compteurs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.mA-compteurs>div{padding:10px 12px!important}.mA-compteurs>div>div:last-child>span:first-child{font-size:24px!important}.mA-compteurs>div>div:last-child>span:last-child{display:none}
        .mA-entete{display:none}
        .mA-ligne{grid-template-columns:1fr auto;gap:6px 12px}
        .mA-ligne>div:nth-child(2),.mA-ligne>div:nth-child(3){grid-column:1/-1}
        .mA-ligne>div:nth-child(4){grid-column:1}
        .mA-desk,.mA-desk-flex{display:none!important}
        .mA-mob{display:inline-flex!important}
      }
    `}</style>
  </div>;
}

// ═════════════════════════════ PROPOSITION B (style Rénovation) ═════════════════════════════
const OMBRE = "0 1px 2px rgba(15,23,42,.06), 0 4px 14px rgba(15,23,42,.06)";
function Widget({ titre, icon, children, action, T, couleur = "#d6a84c" }) {
  return <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, overflow: "hidden", marginBottom: 20 }}>
    <div style={{ padding: "14px 20px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${T.border}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ width: 28, height: 28, borderRadius: 8, background: couleur + "22", color: couleur, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={icon} size={16} /></div>
        <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>{titre}</div></div>
      {action}
    </div>
    <div style={{ padding: "16px 20px" }}>{children}</div>
  </div>;
}
function Tuile({ label, value, sub, icon, color, T }) {
  return <div style={{ background: `linear-gradient(155deg, ${color}12, ${T.card} 60%)`, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
    <div className="mB-ico" style={{ width: 46, height: 46, borderRadius: 13, background: `linear-gradient(135deg, ${color}, ${color}c0)`, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 5px 14px ${color}55` }}><Ic as={icon} size={23} /></div>
    <div><div style={{ fontSize: 11, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: T.text, lineHeight: 1.15 }}>{value}{sub && <span style={{ fontSize: 13, color: T.textMuted, fontWeight: 600, marginLeft: 5 }}>{sub}</span>}</div></div>
  </div>;
}
function CarteDossierB({ d, retard, T }) {
  const t = TYPE[d.type];
  return <div style={{ display: "flex", gap: 12, padding: "12px 14px", borderRadius: 12, background: t.color + "10", border: `1px solid ${t.color}38` }}>
    <div style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: t.color }} />
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: T.text }}>{d.nom} <span style={{ fontSize: 12, color: t.color, fontWeight: 700, marginLeft: 4 }}>{t.label}</span></div>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: retard ? RED : ORANGE, display: "flex", alignItems: "center", gap: 4 }}><Ic as={retard ? AlertTriangle : Clock} size={12} />{d.pourquoi}</span>
      </div>
      <div style={{ fontSize: 13.5, color: T.textSub, marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}><Ic as={ArrowRight} size={13} />{d.action}</div>
      <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ background: t.color, color: "#fff", borderRadius: 6, padding: "2px 8px", fontSize: 11.5, fontWeight: 700 }}>{d.qui}</span>
        {d.balle && <span style={{ background: T.card, border: `1px solid ${T.border}`, color: T.textSub, borderRadius: 6, padding: "2px 8px", fontSize: 11.5, fontWeight: 600 }}>la main : {d.balle}</span>}
        <span style={{ fontSize: 12, color: T.textMuted }}>{d.ref}</span>
        <button className="inv-btn inv-btn-gold inv-btn-sm" style={{ marginLeft: "auto" }}>Traiter</button>
      </div>
    </div>
  </div>;
}
function PropositionB({ T }) {
  const jours = [["Lun 30", 1], ["Mar 1", 3], ["Mer 2", 5, true], ["Jeu 3", 2], ["Ven 4", 4]];
  return <div className="mB" style={{ padding: "28px 32px", maxWidth: 1500, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau />
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, padding: "22px 26px", background: "linear-gradient(120deg,#071426,#11294d 70%,#1f2f55)", boxShadow: "0 10px 30px rgba(7,20,38,.35)", marginBottom: 20 }}>
      <div style={{ position: "absolute", right: -40, top: -60, width: 220, height: 220, borderRadius: 999, background: "radial-gradient(circle, rgba(214,168,76,.55), transparent 65%)" }} />
      <div style={{ fontSize: 12.5, color: "#cbd5e1", fontWeight: 600 }}>Mercredi 2 décembre 2026</div>
      <div style={{ fontSize: 28, color: "#fff", fontWeight: 800, margin: "2px 0 14px" }}>Bonjour Matthieu</div>
      <div style={{ color: "#e2e8f0", fontSize: 15, lineHeight: 1.5, maxWidth: 640 }}>10 dossiers vous attendent aujourd'hui, dont <strong style={{ color: "#fca5a5" }}>5 en retard</strong>. 3 dossiers sont entre les mains d'un partenaire (banque, notaire) et 6 dossiers Invest sont en cours.</div>
    </div>
    <div className="mB-tuiles">
      <Tuile label="En retard" value="5" icon={AlertTriangle} color={RED} T={T} />
      <Tuile label="Aujourd'hui" value="5" icon={Clock} color={ORANGE} T={T} />
      <Tuile label="Confié à l'équipe" value={DELEGUE} icon={UserCheck} color={BLUE} T={T} />
      <Tuile label="Traité aujourd'hui" value="0" sub="/ 10" icon={ShieldCheck} color={GREEN} T={T} />
    </div>
    <div className="mB-corps">
      <div>
        <Widget titre="À traiter maintenant" icon={AlertTriangle} couleur={RED} T={T} action={<div style={{ display: "flex", gap: 6 }}>{["Tous", "Mes dossiers"].map((l, i) => <span key={l} style={{ fontSize: 12.5, fontWeight: 600, padding: "4px 10px", borderRadius: 8, background: i === 0 ? T.accentBg : "transparent", color: i === 0 ? T.accent : T.textSub, border: `1px solid ${i === 0 ? T.accentBorder : T.border}` }}>{l}</span>)}</div>}>
          <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1, color: RED, textTransform: "uppercase", marginBottom: 8 }}>En retard ou bloqué · 5</div>
          <div style={{ display: "grid", gap: 8, marginBottom: 18 }}>{RETARD.map(d => <CarteDossierB key={d.nom} d={d} retard T={T} />)}</div>
          <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1, color: ORANGE, textTransform: "uppercase", marginBottom: 8 }}>Prévu aujourd'hui · 5</div>
          <div style={{ display: "grid", gap: 8 }}>{JOUR.map(d => <CarteDossierB key={d.nom} d={d} T={T} />)}</div>
        </Widget>
      </div>
      <div>
        <Widget titre="Mes priorités du jour" icon={Sparkles} T={T}>
          {["Boucler l'offre rue Fictive", "Ajouter une priorité…", "Ajouter une priorité…"].map((t, i) => <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", color: i ? T.textMuted : T.text, fontWeight: i ? 400 : 600, fontSize: 14 }}><span style={{ width: 22, height: 22, borderRadius: 99, background: i ? T.input : "#d6a84c", color: "#fff", fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>{t}</div>)}
        </Widget>
        <Widget titre="Où en sont les dossiers" icon={Building2} couleur={BLUE} T={T}>
          {ETAPES.map(([l, n]) => <div key={l} style={{ display: "grid", gridTemplateColumns: "96px 1fr 20px", gap: 10, alignItems: "center", padding: "5px 0", fontSize: 13.5, color: T.textSub }}><span>{l}</span><span style={{ height: 8, borderRadius: 99, background: T.input }}><span style={{ display: "block", width: `${n * 33}%`, height: "100%", borderRadius: 99, background: BLUE }} /></span><strong style={{ color: T.text }}>{n}</strong></div>)}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>{BALLES.map(([l, n, c]) => <span key={l} style={{ fontSize: 12, fontWeight: 700, color: c, background: c + "14", border: `1px solid ${c}40`, borderRadius: 6, padding: "2px 8px" }}>{l} : {n}</span>)}</div>
        </Widget>
        <Widget titre="Équipe" icon={Users} couleur={GREEN} T={T}>
          {EQUIPE.map(([n, total, urg]) => <div key={n} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 0", borderTop: `1px solid ${T.border}` }}><span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, color: T.text, fontSize: 14 }}><span style={{ width: 28, height: 28, borderRadius: 99, background: "#d6a84c22", color: "#b8872c", fontWeight: 800, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{n[0]}</span>{n}</span><span style={{ fontSize: 13, color: T.textSub }}>{total} dossiers{urg > 0 && <span style={{ color: RED, fontWeight: 700 }}> · {urg} en retard</span>}</span></div>)}
        </Widget>
      </div>
    </div>
    <Widget titre="Échéances de la semaine" icon={CalendarDays} couleur="#b8872c" T={T}>
      <div className="mB-semaine">{jours.map(([j, n, auj]) => <div key={j} style={{ borderRadius: 12, padding: "12px 14px", border: `1.5px solid ${auj ? "#d6a84c" : T.border}`, background: auj ? "#d6a84c14" : T.card }}><div style={{ fontSize: 12.5, fontWeight: 700, color: auj ? "#b8872c" : T.textSub }}>{j}{auj ? " · aujourd'hui" : ""}</div><div style={{ fontSize: 22, fontWeight: 800, color: T.text, marginTop: 4 }}>{n}</div><div style={{ fontSize: 12, color: T.textMuted }}>échéance{n > 1 ? "s" : ""}</div></div>)}</div>
    </Widget>
    <style>{`
      .mB-tuiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:20px}
      .mB-corps{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:20px;align-items:start}
      .mB-semaine{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
      @media(max-width:1180px){.mB-corps{grid-template-columns:1fr}}
      @media(max-width:900px){.mB{padding:16px!important}.mB-tuiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.mB-tuiles>div{padding:12px!important;gap:10px!important}.mB-ico{width:36px!important;height:36px!important;flex-shrink:0}.mB-ico svg{width:18px;height:18px}.mB-semaine{grid-template-columns:repeat(3,minmax(0,1fr))}}
    `}</style>
  </div>;
}

export default function DashboardMaquette(props) {
  if (V === "A") return <PropositionA {...props} />;
  if (V === "B") return <PropositionB {...props} />;
  return <Original {...props} />;
}
