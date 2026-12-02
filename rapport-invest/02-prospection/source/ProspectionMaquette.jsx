// MAQUETTES de la page Prospection — exemple, données fictives.
// ?v=A : Invest épuré · ?v=B : inspirée de la Rénovation · &fiche=1 : fiche ouverte.
import React from "react";
import Original from "/src/Invest/Prospection.jsx?orig";
import {
  Search, Plus, MoreHorizontal, Phone, MessageSquare, Check, Calendar, Target, Info, X, Mail,
  AlertTriangle, Clock, Users, Euro, ChevronRight, TrendingUp, UserPlus, ArrowRight, Flame, History,
} from "lucide-react";

const P = new URLSearchParams(location.search);
const V = P.get("v");
const FICHE = P.get("fiche");
const RED = "#dc2626", ORANGE = "#d97706", BLUE = "#2563eb", GREEN = "#16a34a", VIOLET = "#7c3aed", GOLD = "#b8872c";
const Ic = ({ as: C, size = 14, color, style }) => <C size={size} strokeWidth={2} color={color} style={{ flexShrink: 0, ...style }} />;

// ── Données fictives (mêmes prospects que la capture « aujourd'hui ») ──
// t : chaud / tiède / froid ; pourquoi : raison lisible de la température.
const PR = [
  { n: "Marc Démo-Faure", s: "nouveau", src: "Instagram", qui: "Camille", act: "Premier appel à faire", quand: null, t: "froid", pq: "Nouveau contact, projet inconnu" },
  { n: "Lucas Démo-Chevalier", s: "nouveau", src: "Fluidify", qui: "Matthieu", act: "Appeler", quand: "auj", t: "froid", pq: "Nouveau contact, projet inconnu" },
  { n: "Nina Exemple-Henry", s: "nouveau", src: "Site internet", qui: null, act: "À attribuer", quand: null, t: "froid", pq: "Sans conseiller" },
  { n: "Aurélie Test-Mercier", s: "contact", src: "Site internet", qui: "Camille", act: "Programmer un RDV", quand: "4 déc.", t: "tiede", pq: "Budget 180 k€ connu" },
  { n: "Chloé Test-Robin", s: "contact", src: "LinkedIn", qui: "Tom", act: "Programmer un RDV", quand: "3 déc.", t: "tiede", pq: "Budget 250 k€ connu" },
  { n: "Yanis Fictif-Masson", s: "contact", src: "Prospection directe", qui: "Camille", act: "Programmer un RDV", quand: "6 déc.", t: "tiede", pq: "Budget 160 k€ connu" },
  { n: "Antoine Exemple-Gauthier", s: "relance", rel: 1, src: "Partenaire", qui: "Matthieu", act: "Appeler", quand: "retard1", t: "tiede", pq: "Recommandé par un partenaire" },
  { n: "Hugo Exemple-Blanc", s: "relance", rel: 2, src: "Site internet", qui: "Matthieu", act: "Envoyer un message", quand: "retard5", t: "froid", pq: "Sans réponse depuis 15 jours" },
  { n: "Manon Fictif-Perrin", s: "relance", rel: 3, src: "Congrès UPI", qui: "Camille", act: "Dernier appel avant clôture", quand: "retard8", t: "froid", pq: "3e relance sans réponse" },
  { n: "Romain Test-Fontaine", s: "rdv", src: "Bouche-à-oreille", qui: "Tom", act: "Envoyer la proposition", quand: "auj", t: "chaud", pq: "RDV fait, projet clair" },
  { n: "Sarah Fictif-Garnier", s: "rdv", src: "Recommandation", qui: "Tom", act: "Envoyer la proposition", quand: "11 déc.", t: "chaud", pq: "Recommandée, RDV fait" },
  { n: "Julie Démo-Morel", s: "proposition", src: "Recommandation", qui: "Matthieu", act: "Relancer la proposition", quand: "5 déc.", t: "chaud", pq: "Proposition envoyée, 400 k€" },
  { n: "Camille Exemple-Rousseau", s: "proposition", src: "Site internet", qui: "Matthieu", act: "Relancer la proposition", quand: "retard2", t: "tiede", pq: "Proposition sans réponse" },
  { n: "Paul Fictif-Vincent", s: "signe", src: "Recommandation", qui: "Matthieu", t: "signe" },
  { n: "Léa Démo-Muller", s: "signe", src: "Partenaire", qui: "Tom", t: "signe" },
];
const COLS = [
  { k: "nouveau", l: "Nouveau", c: "#60a5fa" }, { k: "contact", l: "Contacté", c: "#f59e0b" }, { k: "relance", l: "À relancer", c: "#f97316" },
  { k: "rdv", l: "RDV", c: VIOLET }, { k: "proposition", l: "Proposition", c: "#22c55e" }, { k: "signe", l: "Signé", c: GREEN },
];
const TEMP = { chaud: ["Chaud", RED], tiede: ["Tiède", ORANGE], froid: ["Froid", "#3b82f6"], signe: ["Signé", GREEN] };
const quandTxt = (q) => !q ? "pas de date" : q === "auj" ? "aujourd'hui" : q.startsWith("retard") ? `en retard de ${q.slice(6)} j` : q;
const quandCol = (q, T) => !q ? T.textMuted : q === "auj" ? ORANGE : q.startsWith("retard") ? RED : T.textSub;
const A_TRAITER = PR.filter(p => p.quand && (p.quand === "auj" || p.quand.startsWith("retard"))).sort((a, b) => (b.quand.startsWith("retard") ? +b.quand.slice(6) : 0) - (a.quand.startsWith("retard") ? +a.quand.slice(6) : 0));

function Bandeau({ titre }) {
  return <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#78350f", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
    MAQUETTE {titre} · exemple, données fictives (ce n'est pas l'application en service)
  </div>;
}
function Temp({ t, small }) {
  const [l, c] = TEMP[t];
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: small ? 11 : 12, fontWeight: 700, color: c }}><span style={{ width: 7, height: 7, borderRadius: 99, background: c }} />{l}</span>;
}
function Initiale({ qui }) {
  if (!qui) return <span style={{ fontSize: 11.5, fontWeight: 700, color: RED, border: `1px dashed ${RED}`, borderRadius: 99, padding: "1px 7px", whiteSpace: "nowrap" }}>à attribuer</span>;
  return <span title={qui} style={{ width: 22, height: 22, borderRadius: 99, background: "#d6a84c26", color: GOLD, fontSize: 11, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{qui[0]}</span>;
}

// ─────────────────────────────── Fiche (commune aux deux) ───────────────────────────────
function Fiche({ T }) {
  const etapes = ["Nouveau", "Contacté", "À relancer", "RDV", "Proposition", "Signé"];
  return <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", display: "flex", justifyContent: "flex-end", zIndex: 90 }}>
    <aside style={{ width: "min(560px,100%)", height: "100%", background: T.card, display: "flex", flexDirection: "column", fontFamily: "Inter, sans-serif" }}>
      <div style={{ padding: "20px 24px 14px", borderBottom: `1px solid ${T.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div><div style={{ fontSize: 22, fontWeight: 800, color: T.text }}>Julie Démo-Morel</div>
            <div style={{ color: T.textMuted, fontSize: 13.5, marginTop: 2 }}>Recommandation · Créer du patrimoine · 400 000 € · Port-Démo</div></div>
          <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={X} size={13} /></button>
        </div>
        <div style={{ display: "flex", gap: 4, marginTop: 14 }}>{etapes.map((e, i) => <div key={e} style={{ flex: 1 }}><div style={{ height: 6, borderRadius: 99, background: i <= 4 ? "#22c55e" : T.input }} /><div style={{ fontSize: 11, marginTop: 4, color: i === 4 ? T.text : T.textMuted, fontWeight: i === 4 ? 800 : 500 }}>{e}</div></div>)}</div>
      </div>
      <div style={{ padding: "16px 24px", overflowY: "auto", flex: 1, display: "grid", gap: 14, alignContent: "start" }}>
        <div style={{ border: `1.5px solid ${T.accent}`, background: T.accentBg, borderRadius: 12, padding: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: .5 }}>Prochaine action · Matthieu · vendredi 5 déc.</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: T.text, margin: "4px 0 12px" }}>Relancer la proposition</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Phone} size={13} />Appeler</button>
            <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={MessageSquare} size={13} />Message</button>
            <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={Check} size={13} />C'est fait</button>
            <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={Calendar} size={13} />Reporter</button>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 14px" }}>
          <Temp t="chaud" /><span style={{ fontSize: 13.5, color: T.textSub }}>parce que : proposition envoyée, budget de 400 k€ connu, recommandée par un client.</span>
        </div>
        <div style={{ display: "flex", gap: 18, borderBottom: `1px solid ${T.border}`, fontSize: 14, fontWeight: 700 }}>{["Coordonnées & projet", "Historique (3)", "Notes"].map((o, i) => <span key={o} style={{ padding: "8px 0", color: i === 0 ? T.text : T.textMuted, borderBottom: i === 0 ? `2px solid ${T.accent}` : "none" }}>{o}</span>)}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 14px", fontSize: 14 }}>
          {[["Téléphone", "06 00 00 00 18"], ["E-mail", "contact8@exemple.fr"], ["Conseiller", "Matthieu"], ["Source", "Recommandation"], ["Objectif", "Créer du patrimoine"], ["Budget", "400 000 €"], ["Zone", "Port-Démo"], ["Honoraires estimés", "12 000 € HT"]].map(([l, v]) =>
            <div key={l}><div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{l}</div><div style={{ color: T.text, fontWeight: 600, marginTop: 2 }}>{v}</div></div>)}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: .5, marginTop: 4 }}>Derniers échanges</div>
        {[["il y a 3 j", "Appel", "Proposition reçue, réfléchit avec son conjoint."], ["il y a 8 j", "E-mail", "Envoi de la proposition d'accompagnement."], ["il y a 15 j", "RDV", "Rendez-vous découverte : budget 400 k€."]].map(([q, ty, r]) =>
          <div key={q} style={{ display: "grid", gridTemplateColumns: "78px 1fr", gap: 10, fontSize: 13.5 }}><span style={{ color: T.textMuted }}>{q}</span><span style={{ color: T.text }}><strong>{ty}</strong> — {r}</span></div>)}
      </div>
      <div style={{ padding: "12px 24px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", gap: 8 }}>
        <button className="inv-btn inv-btn-out inv-btn-sm">Classer perdu</button>
        <div style={{ display: "flex", gap: 8 }}><button className="inv-btn inv-btn-out inv-btn-sm">Enregistrer</button><button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={ArrowRight} size={13} />Passer en client</button></div>
      </div>
    </aside>
  </div>;
}

// ═════════════════════════════════ PROPOSITION A ═════════════════════════════════
function CarteA({ p, T }) {
  return <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 11px", boxShadow: T.shadowSm }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "flex-start" }}>
      <span style={{ fontWeight: 700, fontSize: 13.5, color: T.text, lineHeight: 1.25 }}>{p.n}</span><Initiale qui={p.qui} />
    </div>
    {p.s === "signe" ? <div style={{ fontSize: 12.5, color: GREEN, marginTop: 6, fontWeight: 600 }}>Devenu client</div> : <>
      <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 6 }}>{p.act}</div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, alignItems: "center" }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: quandCol(p.quand, T) }}>{quandTxt(p.quand)}</span><Temp t={p.t} small />
      </div>
      {p.rel > 1 && <div style={{ fontSize: 11, marginTop: 6, color: p.rel > 2 ? RED : ORANGE, fontWeight: 700 }}>{p.rel}e relance</div>}
    </>}
  </div>;
}
function PropositionA({ T }) {
  return <div className="pA" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="1 — Invest épuré" />
    <div className="pA-tete">
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Prospection</div>
        <div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>13 prospects en cours · 96 000 € d'honoraires possibles <Ic as={Info} size={13} color={T.textMuted} style={{ verticalAlign: -2 }} /></div></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div className="pA-recherche" style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, background: T.card, borderRadius: 10, padding: "7px 12px", color: T.textMuted, fontSize: 14, width: 240 }}><Ic as={Search} size={14} />Rechercher…</div>
        <div className="pA-desk" style={{ border: `1.5px solid ${T.inputBorder}`, background: T.card, borderRadius: 10, padding: "7px 12px", color: T.text, fontSize: 14 }}>Tous les conseillers ▾</div>
        <button className="inv-btn inv-btn-out inv-btn-sm" title="Importer, coller une liste, actualiser"><Ic as={MoreHorizontal} size={14} /></button>
        <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Nouveau prospect</button>
      </div>
    </div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", margin: "18px 0 14px" }}>
      <div className="pA-seg" style={{ background: T.input, border: `1px solid ${T.border}` }}>{["Pipeline", "Liste", "Planning", "Analyse"].map((l, i) => <button key={l} style={{ background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}>{l}</button>)}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 700, color: RED, background: RED + "10", border: `1px solid ${RED}40`, borderRadius: 99, padding: "5px 12px" }}><Ic as={AlertTriangle} size={13} />4 en retard</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 700, color: ORANGE, background: ORANGE + "10", border: `1px solid ${ORANGE}40`, borderRadius: 99, padding: "5px 12px" }}><Ic as={Clock} size={13} />2 aujourd'hui</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 600, color: T.textSub, border: `1px solid ${T.border}`, borderRadius: 99, padding: "5px 12px" }}><Ic as={Users} size={13} />Regrouper par conseiller</span>
      </div>
    </div>
    <div className="pA-pipe">
      {COLS.map(c => { const l = PR.filter(p => p.s === c.k); return <div key={c.k} style={{ background: T.input, borderRadius: 12, padding: 8, borderTop: `3px solid ${c.c}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 4px 10px", fontWeight: 800, color: T.text, fontSize: 14 }}><span>{c.l}</span><span style={{ color: T.textMuted }}>{l.length}</span></div>
        <div style={{ display: "grid", gap: 8 }}>{l.map(p => <CarteA key={p.n} p={p} T={T} />)}</div>
      </div>; })}
    </div>
    <div style={{ marginTop: 12, fontSize: 13, color: T.textMuted }}>1 prospect classé perdu · <span style={{ color: T.accent, fontWeight: 700 }}>voir</span></div>
    {FICHE && <Fiche T={T} />}
    <style>{`
      .pA-tete{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
      .pA-seg{display:inline-flex;padding:3px;border-radius:10px;gap:2px}
      .pA-seg button{font-family:inherit;font-size:13.5px;font-weight:600;border:none;border-radius:8px;padding:6px 14px;cursor:pointer}
      .pA-pipe{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:start}
      @media(max-width:900px){.pA{padding:16px!important}.pA-pipe{display:flex;overflow-x:auto;scroll-snap-type:x mandatory}.pA-pipe>div{min-width:78%;scroll-snap-align:start}.pA-desk{display:none!important}.pA-recherche{width:100%!important}}
    `}</style>
  </div>;
}

// ═════════════════════════════ PROPOSITION B (style Rénovation) ═════════════════════════════
const OMBRE = "0 1px 2px rgba(15,23,42,.06), 0 4px 14px rgba(15,23,42,.06)";
function Widget({ titre, icon, children, action, T, couleur = "#d6a84c" }) {
  return <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, overflow: "hidden", marginBottom: 20 }}>
    <div style={{ padding: "14px 20px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${T.border}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ width: 28, height: 28, borderRadius: 8, background: couleur + "22", color: couleur, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={icon} size={16} /></div>
        <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>{titre}</div></div>{action}
    </div><div style={{ padding: "16px 20px" }}>{children}</div>
  </div>;
}
function Tuile({ label, value, icon, color, T }) {
  return <div style={{ background: `linear-gradient(155deg, ${color}12, ${T.card} 60%)`, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
    <div className="pB-ico" style={{ width: 46, height: 46, borderRadius: 13, background: `linear-gradient(135deg, ${color}, ${color}c0)`, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 5px 14px ${color}55`, flexShrink: 0 }}><Ic as={icon} size={23} /></div>
    <div><div style={{ fontSize: 11, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, fontWeight: 700 }}>{label}</div><div style={{ fontSize: 26, fontWeight: 800, color: T.text, lineHeight: 1.15 }}>{value}</div></div>
  </div>;
}
function PropositionB({ T }) {
  return <div className="pB" style={{ padding: "26px 30px", maxWidth: 1500, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="2 — Inspirée de la Rénovation" />
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, padding: "22px 26px", background: "linear-gradient(120deg,#071426,#11294d 70%,#1f2f55)", boxShadow: "0 10px 30px rgba(7,20,38,.35)", marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
      <div style={{ position: "absolute", right: -40, top: -60, width: 220, height: 220, borderRadius: 999, background: "radial-gradient(circle, rgba(214,168,76,.55), transparent 65%)" }} />
      <div style={{ position: "relative" }}><div style={{ fontSize: 12.5, color: "#cbd5e1", fontWeight: 600 }}>Prospection</div>
        <div className="pB-titre" style={{ fontSize: 28, color: "#fff", fontWeight: 800, margin: "2px 0 8px" }}>6 prospects à contacter aujourd'hui</div>
        <div style={{ color: "#e2e8f0", fontSize: 15 }}>dont <strong style={{ color: "#fca5a5" }}>4 en retard</strong>. 2 propositions attendent une réponse.</div></div>
      <div style={{ display: "flex", gap: 8, position: "relative", flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(255,255,255,.1)", border: "1px solid rgba(255,255,255,.18)", borderRadius: 10, padding: "8px 12px", color: "#e2e8f0", fontSize: 14, minWidth: 200 }}><Ic as={Search} size={14} />Rechercher…</span>
        <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Nouveau prospect</button>
      </div>
    </div>
    <div className="pB-tuiles">
      <Tuile label="En cours" value="13" icon={Users} color={BLUE} T={T} />
      <Tuile label="À contacter aujourd'hui" value="6" icon={Phone} color={RED} T={T} />
      <Tuile label="RDV et propositions" value="4" icon={Target} color={VIOLET} T={T} />
      <Tuile label="Honoraires possibles" value="96 k€" icon={Euro} color={GREEN} T={T} />
    </div>
    <div className="pB-corps">
      <div>
        <Widget titre="À contacter aujourd'hui" icon={Phone} couleur={RED} T={T} action={<span style={{ fontSize: 12.5, color: T.textMuted }}>du plus en retard au plus récent</span>}>
          <div style={{ display: "grid", gap: 8 }}>{A_TRAITER.map(p => { const c = COLS.find(x => x.k === p.s).c; return <div key={p.n} style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 14px", borderRadius: 12, background: c + "10", border: `1px solid ${c}38` }}>
            <div style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: c }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}><span style={{ fontWeight: 700, fontSize: 15, color: T.text }}>{p.n}</span><span style={{ fontSize: 12, fontWeight: 700, color: c }}>{COLS.find(x => x.k === p.s).l}{p.rel > 1 ? ` · ${p.rel}e relance` : ""}</span><Temp t={p.t} small /></div>
              <div style={{ fontSize: 13.5, color: T.textSub, marginTop: 3 }}>{p.act} · <span style={{ color: quandCol(p.quand, T), fontWeight: 700 }}>{quandTxt(p.quand)}</span> · {p.qui}</div>
            </div>
            <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Phone} size={13} />Appeler</button>
          </div>; })}</div>
        </Widget>
        <Widget titre="Le parcours des prospects" icon={TrendingUp} couleur={BLUE} T={T} action={<span style={{ fontSize: 13, color: T.accent, fontWeight: 700 }}>Ouvrir le pipeline <Ic as={ChevronRight} size={13} style={{ verticalAlign: -2 }} /></span>}>
          <div className="pB-parcours">{COLS.map((c, i) => { const n = PR.filter(p => p.s === c.k).length; return <div key={c.k} style={{ borderRadius: 12, padding: "12px 14px", background: c.c + "14", border: `1px solid ${c.c}40`, position: "relative" }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textSub }}>{c.l}</div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>{n}</div>
            {i < COLS.length - 1 && <Ic as={ChevronRight} size={16} color={T.textMuted} style={{ position: "absolute", right: -13, top: "40%" }} />}
          </div>; })}</div>
          <div style={{ fontSize: 13, color: T.textMuted, marginTop: 10 }}>1 prospect classé perdu ce mois-ci · taux de signature : 2 sur 16 (13 %)</div>
        </Widget>
      </div>
      <div>
        <Widget titre="Par conseiller" icon={Users} couleur={GREEN} T={T}>
          {[["Matthieu", 5, 3], ["Camille", 4, 1], ["Tom", 3, 0]].map(([n, tot, ret]) => <div key={n} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderTop: `1px solid ${T.border}` }}>
            <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, color: T.text, fontSize: 14 }}><Initiale qui={n} />{n}</span>
            <span style={{ fontSize: 13, color: T.textSub }}>{tot} en cours{ret > 0 && <span style={{ color: RED, fontWeight: 700 }}> · {ret} en retard</span>}</span></div>)}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderTop: `1px solid ${T.border}` }}><span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, color: RED, fontSize: 14 }}><Ic as={UserPlus} size={16} />À attribuer</span><span style={{ fontSize: 13, color: RED, fontWeight: 700 }}>1 nouveau contact</span></div>
        </Widget>
        <Widget titre="D'où viennent les prospects (depuis le début)" icon={Flame} couleur={ORANGE} T={T}>
          {[["Site internet", 4, 0], ["Recommandation", 3, 1], ["Partenaire", 2, 1], ["Instagram", 2, 0], ["Autres", 5, 0]].map(([s, n, sig]) => <div key={s} style={{ display: "grid", gridTemplateColumns: "120px 1fr 64px", gap: 10, alignItems: "center", padding: "5px 0", fontSize: 13.5, color: T.textSub }}>
            <span>{s}</span><span style={{ height: 8, borderRadius: 99, background: T.input }}><span style={{ display: "block", width: `${n * 20}%`, height: "100%", borderRadius: 99, background: ORANGE }} /></span><span style={{ textAlign: "right" }}><strong style={{ color: T.text }}>{n}</strong>{sig ? <span style={{ color: GREEN }}> · {sig} signé</span> : ""}</span></div>)}
        </Widget>
        <Widget titre="Importer des prospects" icon={History} couleur={GOLD} T={T}>
          <div style={{ fontSize: 13.5, color: T.textSub }}>Importer un fichier ou coller une liste de contacts.</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button className="inv-btn inv-btn-out inv-btn-sm">Importer un fichier</button><button className="inv-btn inv-btn-out inv-btn-sm">Coller une liste</button></div>
        </Widget>
      </div>
    </div>
    {FICHE && <Fiche T={T} />}
    <style>{`
      .pB-tuiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:20px}
      .pB-corps{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:20px;align-items:start}
      .pB-parcours{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px}
      @media(max-width:1180px){.pB-corps{grid-template-columns:1fr}}
      @media(max-width:900px){.pB-titre{font-size:22px!important}.pB{padding:16px!important}.pB-tuiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.pB-tuiles>div{padding:12px!important;gap:10px!important}.pB-ico{width:36px!important;height:36px!important}.pB-parcours{grid-template-columns:repeat(3,minmax(0,1fr))}}
    `}</style>
  </div>;
}

export default function ProspectionMaquette(props) {
  if (V === "A") return <PropositionA {...props} />;
  if (V === "B") return <PropositionB {...props} />;
  return <Original {...props} />;
}
