// MAQUETTES de la page Biens — exemple, données fictives.
// ?v=A : Invest épuré · ?v=B : style Rénovation, même contenu · &fiche=1 : fiche d'un bien.
import React from "react";
import Original from "/src/Invest/Biens.jsx?orig";
import {
  Search, Plus, SlidersHorizontal, Map as MapIcon, List, BarChart3, Home, MapPin, Phone, ClipboardCheck,
  Calculator, Send, FileText, Pencil, MoreHorizontal, Bell, TrendingUp, Wallet, Building2, Users, Check, AlertTriangle, Upload,
} from "lucide-react";

const P = new URLSearchParams(location.search);
const V = P.get("v"), FICHE = P.get("fiche");
const RED = "#dc2626", ORANGE = "#d97706", BLUE = "#2563eb", GREEN = "#16a34a", VIOLET = "#7c3aed", GOLD = "#b8872c";
const Ic = ({ as: C, size = 14, color, style }) => <C size={size} strokeWidth={2} color={color} style={{ flexShrink: 0, ...style }} />;
const eur = (n) => n == null ? "—" : n.toLocaleString("fr-FR") + " €";

const STAT = { "Offre à faire": ORANGE, "À analyser": "#64748b", "Visite programmée": VIOLET, "Proposé à un client": BLUE, "Agent contacté": "#0891b2", "Visité": GREEN, "Offre envoyée": GOLD };
const BIENS = [
  ["12 rue Fictive", "Ville-Exemple", "Agence Démo", "M. Exemple", "Offre à faire", 243000, 7.8, 120, "3 déc.", false, "01 déc."],
  ["4 avenue Démo", "Bourg-Test", "Particulier", "Mme Fictive", "À analyser", 180360, 8.4, 210, null, false, "28 nov."],
  ["28 place Exemple", "Ville-Exemple", "Agence Test", "M. Démo", "Visite programmée", 307800, 6.9, -40, "4 déc.", false, "25 nov."],
  ["9 impasse Fictive", "Port-Démo", "Agence Démo", "Mme Exemple", "Proposé à un client", 399600, 7.2, 85, "1 déc.", true, "22 nov."],
  ["Adresse à compléter", "Bourg-Test", "—", "—", "À analyser", null, null, null, null, false, "19 nov."],
  ["3 rue Exemple", "Port-Démo", "Agence Fictive", "M. Test", "Agent contacté", 221400, 7.5, 60, "14 déc.", false, "16 nov."],
  ["15 chemin Démo", "Village-Fictif", "Particulier", "M. Fictif", "Visité", 186840, 8.9, 150, "28 nov.", true, "13 nov."],
  ["7 boulevard Test", "Ville-Exemple", "Agence Test", "Mme Démo", "Offre envoyée", 324000, 6.4, -20, "5 déc.", false, "10 nov."],
];

function Bandeau({ titre }) {
  return <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#78350f", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
    MAQUETTE {titre} · exemple, données fictives (ce n'est pas l'application en service)
  </div>;
}
function Statut({ s }) { const c = STAT[s] || "#64748b"; return <span style={{ fontSize: 12, fontWeight: 700, color: c, background: c + "14", border: `1px solid ${c}40`, borderRadius: 99, padding: "2px 9px", whiteSpace: "nowrap" }}>{s}</span>; }
function MiniCarte({ T, h = 150, points = true }) {
  return <div style={{ height: h, borderRadius: 12, overflow: "hidden", position: "relative", background: "linear-gradient(135deg,#e8eef3,#dfe7ee)", border: `1px solid ${T.border}` }}>
    <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }} preserveAspectRatio="none" viewBox="0 0 100 60">
      <path d="M0 40 Q30 30 50 38 T100 30" stroke="#c9d6e2" strokeWidth="3" fill="none" /><path d="M20 0 L35 60" stroke="#d3dde7" strokeWidth="2" /><path d="M70 0 L60 60" stroke="#d3dde7" strokeWidth="2" />
      <path d="M0 15 L100 22" stroke="#d3dde7" strokeWidth="1.5" />
    </svg>
    {points && [[30, 40, GOLD], [55, 30, VIOLET], [70, 60, BLUE], [42, 70, GREEN], [80, 35, ORANGE]].map(([x, y, c], i) => <span key={i} style={{ position: "absolute", left: x + "%", top: y + "%", width: 14, height: 14, borderRadius: 99, background: c, border: "2px solid #fff", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />)}
    <span style={{ position: "absolute", right: 8, bottom: 8, fontSize: 11, color: "#475569", background: "#fff", borderRadius: 6, padding: "2px 7px" }}>Carte (illustration)</span>
  </div>;
}

// ── Liste en tableau contrasté ──
function Tableau({ T, style }) {
  return <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, overflow: "hidden" }}>
    <div className="bL bL-ent" style={{ background: style === "A" ? "#0c1f3a" : T.input, color: style === "A" ? "#e2e8f0" : T.textSub }}>
      <span /><span>Bien</span><span>Statut</span><span>Coût total</span><span>Rendement</span><span>Cash-flow</span><span>Relance</span>
    </div>
    {BIENS.map(([adr, ville, ag, agent, st, cout, rend, cf, rel, retard], k) => <div key={adr} className="bL" style={{ borderTop: `1px solid ${T.border}`, background: k % 2 ? "rgba(15,23,42,.035)" : T.card, borderLeft: `4px solid ${STAT[st] || "#64748b"}` }}>
      <input type="checkbox" style={{ width: 16, height: 16 }} title="Comparer" />
      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, color: adr.startsWith("Adresse") ? ORANGE : T.text, fontSize: 14.5 }}>{adr}</div><div style={{ fontSize: 12.5, color: T.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{ville} · {ag}{agent !== "—" ? ` · ${agent}` : ""}</div></div>
      <span><Statut s={st} /></span>
      <span style={{ fontWeight: 700, color: T.text }}>{eur(cout)}</span>
      <span style={{ fontWeight: 700, color: rend >= 7.5 ? GREEN : rend ? ORANGE : T.textMuted }}>{rend ? rend.toLocaleString("fr-FR") + " %" : "—"}</span>
      <span style={{ fontWeight: 600, color: cf > 0 ? GREEN : cf < 0 ? RED : T.textMuted }}>{cf == null ? "—" : `${cf > 0 ? "+" : ""}${cf} €/mois`}</span>
      <span style={{ fontSize: 13.5, color: retard ? RED : T.textSub, fontWeight: retard ? 700 : 500, display: "flex", alignItems: "center", gap: 4 }}>{retard && <Ic as={Bell} size={12} />}{rel || "—"}</span>
    </div>)}
  </div>;
}
const CSS = `
  .bL{display:grid;grid-template-columns:24px minmax(0,2.6fr) 170px 120px 100px 120px 90px;gap:14px;align-items:center;padding:11px 14px;font-variant-numeric:tabular-nums}
  .bL-ent{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px}
  .bF-corps{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start}
  .bF-chiffres{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
  @media(max-width:1180px){.bF-corps{grid-template-columns:1fr}}
  @media(max-width:900px){
    .bL-ent{display:none}
    .bL{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"bien stat" "cout rend" "cf rel";gap:4px 10px;padding:12px}
    .bL>*:nth-child(1){display:none}.bL>*:nth-child(2){grid-area:bien}.bL>*:nth-child(3){grid-area:stat;justify-self:end}
    .bL>*:nth-child(4){grid-area:cout}.bL>*:nth-child(5){grid-area:rend;justify-self:end}.bL>*:nth-child(6){grid-area:cf;font-size:13px}.bL>*:nth-child(7){grid-area:rel;justify-self:end}
    .bF-chiffres{grid-template-columns:repeat(2,minmax(0,1fr))}
    .bHide{display:none!important}
  }
`;

// ── Fiche d'un bien (commune) : actions en haut, carte réduite, chiffres une seule fois ──
function Fiche({ T }) {
  const ch = [["Prix affiché", "185 000 €"], ["Travaux", "40 000 €"], ["Coût total", "243 000 €"], ["Rendement brut", "7,8 %", GREEN], ["Cash-flow", "+120 €/mois", GREEN]];
  return <div style={{ position: "fixed", inset: 0, background: T.bg, zIndex: 90, overflowY: "auto", fontFamily: "Inter, sans-serif" }}>
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "22px 26px" }}>
      <Bandeau titre={"— fiche d'un bien"} />
      <div style={{ fontSize: 13, color: T.textMuted }}>Stock de biens › 12 rue Fictive</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", margin: "4px 0 14px" }}>
        <div><div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><span style={{ fontSize: 26, fontWeight: 800, color: T.text }}>12 rue Fictive</span><Statut s="Offre à faire" /></div>
          <div style={{ fontSize: 13.5, color: T.textSub, marginTop: 2 }}>B-2026-010 · Ville-Exemple · Agence Démo · M. Exemple, 06 00 00 00 50 · suivi par Matthieu</div></div>
        <div style={{ display: "flex", gap: 8 }}><button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={Pencil} size={13} />Modifier</button><button className="inv-btn inv-btn-out inv-btn-sm" title="Supprimer, valider l'adresse…"><Ic as={MoreHorizontal} size={14} /></button></div>
      </div>
      {/* Actions rapides : en tête de fiche */}
      <div style={{ background: T.card, border: `1.5px solid ${T.accentBorder}`, borderRadius: 14, padding: 14, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", boxShadow: T.shadowSm }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: .6, marginRight: 6 }}>Actions</div>
        <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Send} size={13} />Faire une offre</button>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={ClipboardCheck} size={13} />Visite terrain</button>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={Calculator} size={13} />Simulateur</button>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={Users} size={13} />Proposer à un client</button>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={FileText} size={13} />Dossier investisseur</button>
        <span className="bHide" style={{ marginLeft: "auto", fontSize: 13, color: ORANGE, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}><Ic as={Bell} size={13} />Relance prévue le 3 déc.</span>
      </div>
      <div className="bF-chiffres" style={{ margin: "14px 0" }}>{ch.map(([l, v, c]) => <div key={l} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px" }}><div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{l}</div><div style={{ fontSize: 19, fontWeight: 800, color: c || T.text, marginTop: 2 }}>{v}</div></div>)}</div>
      <div className="bF-corps">
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ fontWeight: 800, color: T.text }}>Avis Profero</div>
              <span style={{ fontSize: 13, fontWeight: 800, color: ORANGE, background: ORANGE + "14", border: `1px solid ${ORANGE}40`, borderRadius: 99, padding: "3px 11px" }}>À challenger · 24 / 100</span>
            </div>
            <div style={{ fontSize: 13.5, color: T.textSub, marginTop: 8 }}>Un seul verdict, expliqué : rentabilité correcte, mais <b>loyers cibles, surface et prix d'offre</b> à compléter avant de décider.</div>
            <div style={{ display: "grid", gap: 6, marginTop: 12 }}>{[["Rentabilité", 62, GREEN], ["Cash-flow", 30, ORANGE], ["Dossier complet", 0, RED]].map(([l, n, c]) =>
              <div key={l} style={{ display: "grid", gridTemplateColumns: "130px 1fr 96px", gap: 10, alignItems: "center", fontSize: 13 }}><span style={{ color: T.textSub }}>{l}</span><span style={{ height: 8, borderRadius: 99, background: T.input }}><span style={{ display: "block", height: "100%", width: Math.max(n, 2) + "%", background: c, borderRadius: 99 }} /></span><span style={{ color: T.textMuted, textAlign: "right", whiteSpace: "nowrap" }}>note {n}/100</span></div>)}</div>
          </div>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 16 }}>
            <div style={{ fontWeight: 800, color: T.text, marginBottom: 8 }}>Le bien</div>
            {[["Adresse", "12 rue Fictive, 49000 Ville-Exemple"], ["Source", "Agence Démo"], ["Interlocuteur", "M. Exemple · 06 00 00 00 50"], ["Date de visite", "à planifier"], ["Offre envisagée", "à définir"]].map(([l, v], i) =>
              <div key={l} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 10px", borderRadius: 8, background: i % 2 ? "rgba(15,23,42,.035)" : "transparent", fontSize: 14 }}><span style={{ color: T.textMuted }}>{l}</span><span style={{ color: T.text, fontWeight: 600, textAlign: "right" }}>{v}</span></div>)}
          </div>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><div style={{ fontWeight: 800, color: T.text }}>Documents · 0</div><button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={Upload} size={13} />Ajouter</button></div>
            <div style={{ fontSize: 13, color: T.textMuted, marginTop: 6 }}>Photos, devis, plans… ou lier le dossier Google Drive du bien.</div>
          </div>
        </div>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 12 }}>
            <MiniCarte T={T} h={140} points={false} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, fontSize: 13 }}><span style={{ color: T.textSub, display: "flex", alignItems: "center", gap: 5 }}><Ic as={MapPin} size={13} />Ville-Exemple</span><span style={{ color: T.accent, fontWeight: 700 }}>Agrandir</span></div>
          </div>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 16 }}>
            <div style={{ fontWeight: 800, color: T.text }}>Clients qui correspondent · 3</div>
            <div style={{ fontSize: 12.5, color: T.textMuted, margin: "2px 0 8px" }}>Budget compatible et stratégie renseignée seulement</div>
            {[["Julien Exemple-Martin", "320 000 €"], ["Sophie Fictif-Bernard", "450 000 €"], ["Laura Fictif-Roux", "390 000 €"]].map(([n, b], i) =>
              <div key={n} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", borderRadius: 8, background: i % 2 ? "rgba(15,23,42,.035)" : "transparent", fontSize: 14 }}><span style={{ color: T.text, fontWeight: 600 }}>{n}<span style={{ color: T.textMuted, fontWeight: 400 }}> · {b}</span></span><span style={{ color: T.accent, fontWeight: 700, fontSize: 13 }}>Proposer</span></div>)}
            <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 6 }}>5 autres clients ont une stratégie à compléter.</div>
          </div>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 16 }}>
            <div style={{ fontWeight: 800, color: T.text, marginBottom: 6 }}>Historique</div>
            {[["2 déc.", "Statut : Offre à faire"], ["1 déc.", "Bien créé depuis le Sourcing"]].map(([d, t]) => <div key={d} style={{ display: "grid", gridTemplateColumns: "54px 1fr", gap: 8, fontSize: 13.5, padding: "5px 0" }}><span style={{ color: T.textMuted }}>{d}</span><span style={{ color: T.text }}>{t}</span></div>)}
          </div>
        </div>
      </div>
    </div>
    <style>{CSS}</style>
  </div>;
}

function PropositionA({ T }) {
  return <div className="biA" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="1 — Invest épuré" />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Biens</div><div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>8 biens en stock · <span style={{ color: RED, fontWeight: 700 }}>2 à relancer</span></div></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <div className="biA-rech" style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, background: T.card, borderRadius: 10, padding: "7px 12px", color: T.textMuted, fontSize: 14, width: 220 }}><Ic as={Search} size={14} />Adresse, ville, agent…</div>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={SlidersHorizontal} size={13} />Filtres</button>
        <button className="inv-btn inv-btn-out inv-btn-sm bHide"><Ic as={BarChart3} size={13} />Comparer</button>
        <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Nouveau bien</button>
      </div>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "18px 0 12px" }}>
      <div className="biA-seg" style={{ background: T.input, border: `1px solid ${T.border}` }}>{[["Liste", List], ["Carte", MapIcon]].map(([l, ic], i) => <button key={l} style={{ background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}><Ic as={ic} size={13} style={{ verticalAlign: -2, marginRight: 5 }} />{l}</button>)}</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{["Tous", "À relancer 2", "À analyser 2", "Offres 2"].map((l, i) => <span key={l} style={{ fontSize: 13, fontWeight: 700, padding: "5px 11px", borderRadius: 99, border: `1px solid ${i ? T.border : T.accentBorder}`, background: i ? "transparent" : T.accentBg, color: i ? (i === 1 ? RED : T.textSub) : T.accent }}>{l}</span>)}</div>
    </div>
    <Tableau T={T} style="A" />
    <div style={{ marginTop: 10, fontSize: 13, color: T.textMuted }}>1 bien abandonné · <span style={{ color: T.accent, fontWeight: 700 }}>voir</span>. La carte s'ouvre dans l'onglet « Carte ».</div>
    {FICHE && <Fiche T={T} />}
    <style>{`.biA-seg{display:inline-flex;padding:3px;border-radius:10px;gap:2px}.biA-seg button{font-family:inherit;font-size:13.5px;font-weight:600;border:none;border-radius:8px;padding:6px 14px;cursor:pointer}
      @media(max-width:900px){.biA{padding:16px!important}.biA-rech{width:100%!important}} ${CSS}`}</style>
  </div>;
}

const OMBRE = "0 1px 2px rgba(15,23,42,.06), 0 4px 14px rgba(15,23,42,.06)";
function Tuile({ label, value, icon, color, T }) {
  return <div className="biB-tuile" style={{ background: `linear-gradient(155deg, ${color}12, ${T.card} 60%)`, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
    <div className="biB-ico" style={{ width: 42, height: 42, borderRadius: 12, background: `linear-gradient(135deg, ${color}, ${color}c0)`, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 5px 14px ${color}55`, flexShrink: 0 }}><Ic as={icon} size={21} /></div>
    <div><div style={{ fontSize: 10.5, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, fontWeight: 700 }}>{label}</div><div style={{ fontSize: 24, fontWeight: 800, color: T.text, lineHeight: 1.15 }}>{value}</div></div>
  </div>;
}
function Bloc({ titre, icon, couleur, children, action, T }) {
  return <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, overflow: "hidden" }}>
    <div style={{ padding: "14px 20px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ width: 28, height: 28, borderRadius: 8, background: couleur + "22", color: couleur, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={icon} size={16} /></div><div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>{titre}</div></div>{action}
    </div><div style={{ padding: 12 }}>{children}</div>
  </div>;
}
function PropositionB({ T }) {
  return <div className="biB" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="2 — Style Rénovation, même contenu" />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Stock de biens</div><div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>Carte, liste et comparateur des biens repérés</div></div>
      <div style={{ display: "flex", gap: 8 }}><button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={BarChart3} size={13} />Comparateur</button><button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Nouveau bien</button></div>
    </div>
    <div className="biB-tuiles">
      <Tuile label="Biens en stock" value="8" icon={Home} color={BLUE} T={T} />
      <Tuile label="À relancer" value="2" icon={Bell} color={RED} T={T} />
      <Tuile label="Offres en cours" value="2" icon={Send} color={ORANGE} T={T} />
      <Tuile label="Rendement moyen" value="7,6 %" icon={TrendingUp} color={GREEN} T={T} />
    </div>
    <div className="biB-corps">
      <Bloc titre="Biens en stock · 8" icon={Building2} couleur={GOLD} T={T} action={<span style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, borderRadius: 10, padding: "6px 12px", color: T.textMuted, fontSize: 14, minWidth: 200 }}><Ic as={Search} size={14} />Rechercher…</span>}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>{["Statut ▾", "Ville ▾", "Agent ▾", "Date d'entrée ▾", "À relancer"].map((l, i) => <span key={l} style={{ fontSize: 13, fontWeight: 600, padding: "5px 10px", borderRadius: 8, color: i === 4 ? RED : T.textSub, border: `1px solid ${i === 4 ? RED + "55" : T.border}` }}>{l}</span>)}</div>
        <Tableau T={T} style="B" />
      </Bloc>
      <div className="bHide"><Bloc titre="Carte · 7 / 8 positionnés" icon={MapPin} couleur={BLUE} T={T}><MiniCarte T={T} h={200} />
        <div style={{ fontSize: 12.5, color: ORANGE, marginTop: 8 }}>1 adresse à compléter pour placer le bien sur la carte.</div></Bloc></div>
    </div>
    {FICHE && <Fiche T={T} />}
    <style>{`.biB-tuiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
      .biB-corps{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:18px;align-items:start}
      @media(max-width:1800px){.biB-corps{grid-template-columns:1fr}}
      @media(max-width:900px){.biB{padding:16px!important}.biB-tuiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.biB-tuile{padding:10px 12px!important;gap:10px!important}.biB-ico{width:34px!important;height:34px!important}} ${CSS}`}</style>
  </div>;
}

export default function BiensMaquette(props) {
  if (V === "A") return <PropositionA {...props} />;
  if (V === "B") return <PropositionB {...props} />;
  return <Original {...props} />;
}
