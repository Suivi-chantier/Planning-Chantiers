// MAQUETTES de la page Sourcing — exemple, données fictives.
// ?v=A : Invest épuré · ?v=B : style Rénovation, même contenu · &ajout=1 : ajout d'annonce.
import React from "react";
import Original from "/src/Invest/Sourcing.jsx?orig";
import {
  Search, Plus, SlidersHorizontal, Link2, ExternalLink, Home, Radar, Star, Phone, TrendingDown, Clock,
  ArrowRight, Settings2, Image as ImageIcon, X, Info, Building2,
} from "lucide-react";

const P = new URLSearchParams(location.search);
const V = P.get("v"), AJOUT = P.get("ajout");
const RED = "#dc2626", ORANGE = "#d97706", BLUE = "#2563eb", GREEN = "#16a34a", VIOLET = "#7c3aed", GOLD = "#b8872c";
const Ic = ({ as: C, size = 14, color, style }) => <C size={size} strokeWidth={2} color={color} style={{ flexShrink: 0, ...style }} />;

const ANN = [
  ["Immeuble de 3 lots à rénover", "Ville-Exemple", 245000, 180, "Leboncoin", 86, "A+", "À analyser", "1 j"],
  ["Immeuble mixte commerce + 2 logements", "Ville-Exemple", 320000, 210, "SeLoger", 79, "A", "Offre envisageable", "9 j"],
  ["Maison de ville avec dépendance", "Bourg-Test", 168000, 120, "SeLoger", 78, "A", "Intéressant", "2 j"],
  ["Appartement T3 travaux", "Port-Démo", 98000, 64, "Leboncoin", 71, "A", "À contacter", "3 j"],
  ["Plateau à aménager centre-ville", "Ville-Exemple", 135000, 150, "SeLoger", 63, "B", "Nouveau", "4 j"],
  ["Maison 4 chambres, division possible", "Bourg-Test", 210000, 140, "Leboncoin", 62, "B", "Contacté", "5 j"],
  ["Longère à restaurer", "Village-Fictif", 89000, 160, "Lien importé", 58, "B", "Visite à prévoir", "8 j"],
  ["T2 lumineux proche gare", "Port-Démo", 115000, 45, "SeLoger", 48, "C", "Nouveau", "6 j"],
  ["Maison plain-pied", "Village-Fictif", 159000, 95, "Leboncoin", 29, "D", "Nouveau", "10 j"],
];
const CAT = { "A+": GREEN, A: "#22c55e", B: BLUE, C: ORANGE, D: "#64748b" };
const eur = (n) => n.toLocaleString("fr-FR") + " €";

function Bandeau({ titre }) {
  return <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#78350f", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
    MAQUETTE {titre} · exemple, données fictives (ce n'est pas l'application en service)
  </div>;
}
function Cat({ c }) { return <span style={{ display: "inline-flex", minWidth: 30, justifyContent: "center", fontWeight: 800, fontSize: 12.5, color: "#fff", background: CAT[c], borderRadius: 7, padding: "2px 7px" }}>{c}</span>; }

// Étapes du travail de sourcing, rendues explicites (la collecte n'est pas automatique)
function Parcours({ T, style }) {
  const et = [["1", "Mes recherches", "3 enregistrées, 2 actives", Settings2], ["2", "Ouvrir les portails", "liens Leboncoin et SeLoger prêts", ExternalLink], ["3", "Coller les annonces", "un ou plusieurs liens à la fois", Link2], ["4", "Qualifier", "9 annonces notées", Star]];
  return <div className="sP-parcours">{et.map(([n, t, s, ic], i) =>
    <div key={n} className="sP-etape" style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 14px", borderRadius: 12, background: style === "B" ? [BLUE, VIOLET, ORANGE, GREEN][i] + "10" : T.card, border: `1px solid ${style === "B" ? [BLUE, VIOLET, ORANGE, GREEN][i] + "40" : T.border}` }}>
      <span style={{ width: 30, height: 30, borderRadius: 99, background: style === "B" ? [BLUE, VIOLET, ORANGE, GREEN][i] : "#0c1f3a", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13 }}>{n}</span>
      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, color: T.text, fontSize: 14 }}>{t}</div><div className="sP-sous" style={{ fontSize: 12.5, color: T.textMuted }}>{s}</div></div>
      {i === 1 && <button className="inv-btn inv-btn-out inv-btn-sm sP-btn" style={{ marginLeft: "auto" }}>Ouvrir</button>}
      {i === 2 && <button className="inv-btn inv-btn-gold inv-btn-sm sP-btn" style={{ marginLeft: "auto" }}>Coller</button>}
    </div>)}</div>;
}
function Tableau({ T, style }) {
  return <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, overflow: "hidden" }}>
    <div className="sP-ligne sP-ent" style={{ background: style === "A" ? "#0c1f3a" : T.input, color: style === "A" ? "#e2e8f0" : T.textSub }}>
      <span /><span>Annonce</span><span>Prix</span><span>Surface · €/m²</span><span>Note</span><span>Statut</span><span>Vue il y a</span><span />
    </div>
    {ANN.map(([t, v, prix, surf, src, sc, c, st, age], k) => <div key={t} className="sP-ligne" style={{ borderTop: `1px solid ${T.border}`, background: k % 2 ? "rgba(15,23,42,.035)" : T.card, borderLeft: `4px solid ${CAT[c]}` }}>
      <span style={{ width: 54, height: 40, borderRadius: 8, background: T.input, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={ImageIcon} size={16} color={T.textMuted} /></span>
      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, color: T.text, fontSize: 14.5 }}>{t}</div><div style={{ fontSize: 12.5, color: T.textMuted }}>{v} · {src} · <span style={{ color: GOLD, fontWeight: 600 }}>voir l'annonce</span></div></div>
      <span style={{ fontWeight: 700, color: T.text }}>{eur(prix)}</span>
      <span style={{ color: T.textSub, fontSize: 13.5 }}>{surf} m² · {eur(Math.round(prix / surf))}</span>
      <span style={{ display: "flex", gap: 6, alignItems: "center" }}><Cat c={c} /><span style={{ fontWeight: 700, color: T.text }}>{sc}</span></span>
      <span style={{ fontSize: 13.5, color: T.textSub }}>{st}</span>
      <span style={{ fontSize: 13, color: T.textMuted }}>{age}</span>
      <span style={{ textAlign: "right" }}>{["A+", "A"].includes(c) ? <button className="inv-btn inv-btn-gold inv-btn-sm">Créer le bien</button> : <button className="inv-btn inv-btn-out inv-btn-sm">Qualifier</button>}</span>
    </div>)}
  </div>;
}
function Ajout({ T }) {
  return <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", display: "flex", justifyContent: "flex-end", zIndex: 90 }}>
    <aside style={{ width: "min(520px,100%)", height: "100%", background: T.card, padding: 24, overflowY: "auto", fontFamily: "Inter, sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}><div style={{ fontSize: 21, fontWeight: 800, color: T.text }}>Ajouter des annonces</div><button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={X} size={13} /></button></div>
      <div style={{ fontSize: 13.5, color: T.textSub, marginTop: 4 }}>Collez un ou plusieurs liens Leboncoin ou SeLoger, un par ligne.</div>
      <div style={{ marginTop: 14, border: `1.5px solid ${T.inputBorder}`, borderRadius: 10, padding: 12, minHeight: 90, color: T.text, fontSize: 13.5, lineHeight: 1.7, background: T.input }}>https://exemple.fr/annonce-11<br />https://exemple.fr/annonce-12</div>
      <button className="inv-btn inv-btn-gold" style={{ width: "100%", justifyContent: "center", marginTop: 12 }}>Importer et noter les 2 annonces</button>
      <div style={{ margin: "20px 0 10px", fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: .5 }}>ou saisir une annonce à la main</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {["Titre", "Lien", "Prix", "Surface (m²)", "Ville", "Type de bien"].map(l => <div key={l}><div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{l}</div><div style={{ border: `1.5px solid ${T.inputBorder}`, borderRadius: 8, padding: "8px 10px", marginTop: 3, background: T.input, height: 18 }} /></div>)}
      </div>
      <div style={{ marginTop: 16, padding: 14, borderRadius: 12, border: `1px dashed ${T.border}`, color: T.textMuted, fontSize: 13.5, display: "flex", gap: 8, alignItems: "center" }}><Ic as={Info} size={15} />La note s'affichera dès que le prix et la surface seront saisis.</div>
    </aside>
  </div>;
}
const CSS = `
  .sP-parcours{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
  .sP-ligne{display:grid;grid-template-columns:54px minmax(0,2.4fr) 110px 150px 90px 140px 80px 120px;gap:14px;align-items:center;padding:10px 14px}
  .sP-ent{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px}
  @media(max-width:1180px){.sP-parcours{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media(max-width:900px){
    .sP-parcours{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .sP-etape{padding:8px 10px!important;gap:8px!important}.sP-etape>span{width:24px!important;height:24px!important;font-size:12px!important}
    .sP-sous,.sP-btn{display:none!important}
    .sP-ent{display:none}
    .sP-ligne{grid-template-columns:48px minmax(0,1fr) auto;grid-template-areas:"img titre titre" "img prix note" "img surf surf" "act act act";gap:4px 12px;padding:12px}
    .sP-ligne>*:nth-child(1){grid-area:img;align-self:start;width:48px!important}
    .sP-ligne>*:nth-child(2){grid-area:titre}
    .sP-ligne>*:nth-child(3){grid-area:prix}
    .sP-ligne>*:nth-child(4){grid-area:surf;font-size:12.5px!important}
    .sP-ligne>*:nth-child(5){grid-area:note;justify-self:end}
    .sP-ligne>*:nth-child(6),.sP-ligne>*:nth-child(7){display:none}
    .sP-ligne>*:nth-child(8){grid-area:act;text-align:left!important;margin-top:6px}
    .sP-ligne>*:nth-child(8) button{width:100%;justify-content:center}
  }
`;

function PropositionA({ T }) {
  return <div className="sA" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="1 — Invest épuré" />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Sourcing</div>
        <div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>9 annonces à qualifier · <span style={{ color: GREEN, fontWeight: 700 }}>4 notées A ou A+</span> · 1 à contacter</div></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <div className="sA-rech" style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, background: T.card, borderRadius: 10, padding: "7px 12px", color: T.textMuted, fontSize: 14, width: 220 }}><Ic as={Search} size={14} />Ville, titre…</div>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={SlidersHorizontal} size={13} />Filtres</button>
        <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Ajouter des annonces</button>
      </div>
    </div>
    <div style={{ margin: "18px 0 14px" }}><Parcours T={T} style="A" /></div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
      <div className="sA-seg" style={{ background: T.input, border: `1px solid ${T.border}` }}>{["Annonces à qualifier", "Mes recherches", "Historique"].map((l, i) => <button key={l} style={{ background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}>{l}</button>)}</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{["Toutes", "A+ et A", "B", "C et D"].map((l, i) => <span key={l} style={{ fontSize: 13, fontWeight: 700, padding: "5px 11px", borderRadius: 99, border: `1px solid ${i ? T.border : T.accentBorder}`, background: i ? "transparent" : T.accentBg, color: i ? T.textSub : T.accent }}>{l}</span>)}</div>
    </div>
    <Tableau T={T} style="A" />
    <div style={{ marginTop: 10, fontSize: 13, color: T.textMuted }}>1 annonce non retenue · <span style={{ color: T.accent, fontWeight: 700 }}>voir</span>. Le suivi des baisses de prix apparaîtra quand la collecte sera automatique.</div>
    {AJOUT && <Ajout T={T} />}
    <style>{`.sA-seg{display:inline-flex;padding:3px;border-radius:10px;gap:2px}.sA-seg button{font-family:inherit;font-size:13.5px;font-weight:600;border:none;border-radius:8px;padding:6px 14px;cursor:pointer;white-space:nowrap}
      @media(max-width:900px){.sA{padding:16px!important}.sA-rech{width:100%!important}.sA-seg{max-width:100%;overflow-x:auto}} ${CSS}`}</style>
  </div>;
}

const OMBRE = "0 1px 2px rgba(15,23,42,.06), 0 4px 14px rgba(15,23,42,.06)";
function Tuile({ label, value, icon, color, T, note }) {
  return <div style={{ background: `linear-gradient(155deg, ${color}12, ${T.card} 60%)`, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }} className="sB-tuile">
    <div className="sB-ico" style={{ width: 42, height: 42, borderRadius: 12, background: `linear-gradient(135deg, ${color}, ${color}c0)`, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 5px 14px ${color}55`, flexShrink: 0 }}><Ic as={icon} size={21} /></div>
    <div style={{ minWidth: 0 }}><div style={{ fontSize: 10.5, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, fontWeight: 700 }}>{label}</div><div style={{ fontSize: note ? 14 : 24, fontWeight: 800, color: note ? T.textMuted : T.text, lineHeight: 1.2, marginTop: note ? 4 : 0 }}>{value}</div></div>
  </div>;
}
function PropositionB({ T }) {
  return <div className="sB" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="2 — Style Rénovation, même contenu" />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Sourcing</div><div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>Repérer, noter et qualifier les annonces avant d'en faire un bien</div></div>
      <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Ajouter des annonces</button>
    </div>
    <div className="sB-tuiles">
      <Tuile label="Annonces repérées" value="10" icon={Radar} color={BLUE} T={T} />
      <Tuile label="Opportunités A / A+" value="4" icon={Star} color={GREEN} T={T} />
      <Tuile label="À contacter" value="1" icon={Phone} color={ORANGE} T={T} />
      <Tuile label="Baisses de prix" value="Suivi non disponible" icon={TrendingDown} color={"#64748b"} T={T} note />
      <Tuile label="En ligne depuis +45 j" value="Suivi non disponible" icon={Clock} color={"#64748b"} T={T} note />
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "12px 16px", margin: "18px 0", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ display: "flex", gap: 4, background: T.input, borderRadius: 10, padding: 3, maxWidth: "100%", overflowX: "auto" }}>{["Vue d'ensemble", "Annonces à qualifier", "Recherches portails", "Importer", "Paramètres & historique"].map((l, i) => <span key={l} style={{ fontSize: 13.5, fontWeight: 600, padding: "6px 12px", whiteSpace: "nowrap", borderRadius: 8, background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}>{l}</span>)}</div>
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, overflow: "hidden", marginBottom: 18 }}>
      <div style={{ padding: "14px 20px 12px", display: "flex", alignItems: "center", gap: 10, borderBottom: `1px solid ${T.border}` }}><div style={{ width: 28, height: 28, borderRadius: 8, background: VIOLET + "22", color: VIOLET, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={ArrowRight} size={16} /></div><div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>Comment ça marche · 4 étapes</div></div>
      <div style={{ padding: 14 }}><Parcours T={T} style="B" /></div>
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, overflow: "hidden" }}>
      <div style={{ padding: "14px 20px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ width: 28, height: 28, borderRadius: 8, background: GREEN + "22", color: GREEN, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={Star} size={16} /></div><div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>Meilleures annonces · 9</div></div>
        <span style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, borderRadius: 10, padding: "6px 12px", color: T.textMuted, fontSize: 14, minWidth: 200 }}><Ic as={Search} size={14} />Ville, titre…</span>
      </div>
      <div style={{ padding: 12 }}><Tableau T={T} style="B" /></div>
    </div>
    {AJOUT && <Ajout T={T} />}
    <style>{`.sB-tuiles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
      @media(max-width:1180px){.sB-tuiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media(max-width:900px){.sB{padding:16px!important}.sB-tuiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.sB-tuile{padding:10px 12px!important;gap:10px!important}.sB-tuile:last-child{grid-column:1/-1}.sB-ico{width:34px!important;height:34px!important}} ${CSS}`}</style>
  </div>;
}

export default function SourcingMaquette(props) {
  if (V === "A") return <PropositionA {...props} />;
  if (V === "B") return <PropositionB {...props} />;
  return <Original {...props} />;
}
