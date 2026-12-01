// src/Invest/opportunites/DiffusionsOpportunite.jsx — section « Diffusions » du
// détail d'une opportunité (tâche 13). Deux compteurs séparés : supports
// générés (ce qu'on a produit) et diffusions réelles (ce qu'on a envoyé).
// Les règles sont dans registre.mjs ; ici, affichage et appels à la base.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { gestesDisponibles } from "./transitions.js";
import { changerStatut, aujourdhui } from "./detailOpportunite.js";
import {
  CANAUX, LIBELLES_CANAUX, LIBELLES_TYPES, compteurs, diffusionsChronologiques, supportsDiffusables, peutDiffuser, ligneDiffusion, proposerCommercialisation,
} from "./registre.js";
import { chargerRegistre, enregistrerDiffusion } from "./registreSupabase.js";
import { urlFichierFige } from "./fichiersSupabase.js";

const ROUGE = "#dc2626", VERT = "#16a34a";
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const heureFr = (iso) => (iso ? `${dateFr(iso)} ${String(iso).slice(11, 16)}` : "—");

export default function DiffusionsOpportunite({ T, opp, courante, utilisateur, nomDe, rafraichir, version: cle }) {
  const [reg, setReg] = useState({ supports: [], diffusions: [], ok: true });
  const [ouvert, setOuvert] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [raisons, setRaisons] = useState([]);
  const [info, setInfo] = useState("");
  const jour = aujourdhui();
  const [saisie, setSaisie] = useState({ canal: "whatsapp", cible: "", date: jour, support_id: "", commentaire: "" });

  const charger = useCallback(async () => { setReg(await chargerRegistre(supabase, opp.id)); }, [opp.id]);
  useEffect(() => { charger(); }, [charger, cle]);

  const nb = compteurs(reg.supports, reg.diffusions);
  const propose = useMemo(() => supportsDiffusables(reg.supports, opp.version_courante_id), [reg.supports, opp.version_courante_id]);
  const garde = peutDiffuser({ opportunite: opp, supports: reg.supports, version: courante, aujourdhui: jour });
  const lib = (id) => { const s = reg.supports.find((x) => x.id === id); return s ? `${LIBELLES_TYPES[s.type] || s.type} (${s.variante}), généré le ${dateFr(s.genere_le)}` : "—"; };
  const champ = { width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.input, color: T.text, fontSize: 13, boxSizing: "border-box" };
  const lab = { fontSize: 11, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 };

  // Fichier figé : lien signé demandé au clic (il expire), fenêtre ouverte tout de suite pour ne pas être bloquée.
  const ouvrirFichier = async (chemin) => {
    const win = window.open("", "_blank");
    const url = await urlFichierFige(supabase, chemin);
    if (!url) { if (win) win.close(); setInfo("Le fichier figé n'a pas pu être ouvert (lien non obtenu)."); return; }
    if (win) win.location.href = url; else window.location.href = url;
  };
  const lienFichier = (s) => (s?.diffusable && s.chemin
    ? <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => ouvrirFichier(s.chemin)}>Ouvrir le fichier figé</button>
    : null);
  const fichiersFiges = reg.supports.filter((s) => s.diffusable === true);

  const enregistrer = async () => {
    const r = ligneDiffusion({ opportunite: opp, supports: reg.supports, version: courante, saisie: { ...saisie, support_id: saisie.support_id || propose[0]?.id }, auteurId: utilisateur?.id, aujourdhui: jour });
    if (!r.ok) { setRaisons(r.raisons); return; }
    setOccupe(true); setRaisons([]); setInfo("");
    const premiere = proposerCommercialisation(opp, reg.diffusions);
    const e = await enregistrerDiffusion(supabase, r.ligne, utilisateur?.id);
    if (!e.ok) { setRaisons([`La base a refusé l'enregistrement : ${e.erreur}`]); setOccupe(false); return; }
    setOuvert(false); setSaisie({ canal: "whatsapp", cible: "", date: jour, support_id: "", commentaire: "" });
    if (premiere) {
      const g = gestesDisponibles({ opportunite: opp, version: courante, versionATravailler: null, utilisateur, checklist: null, aujourdhui: jour }).find((x) => x.vers === "en_commercialisation");
      if (g?.possible && window.confirm("C'est la première diffusion de cette opportunité. La passer « en commercialisation » ?")) {
        const t = await changerStatut(supabase, opp, "en_commercialisation", utilisateur?.id);
        setInfo(t.ok ? "Diffusion enregistrée ; l'opportunité est passée en commercialisation." : `Diffusion enregistrée ; passage en commercialisation refusé : ${t.erreur}`);
      } else if (g && !g.possible) setInfo(`Diffusion enregistrée ; passage en commercialisation impossible : ${g.raisons.join(" ")}`);
      else setInfo("Diffusion enregistrée ; l'opportunité reste « validée ».");
    } else setInfo("Diffusion enregistrée.");
    await charger(); setOccupe(false); rafraichir?.();
  };

  return (
    <div data-section="diffusions" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 900, color: T.text }}>Diffusions</div>
        <button className="inv-btn inv-btn-gold inv-btn-sm" disabled={occupe || !garde.ok} onClick={() => { setOuvert((o) => !o); setRaisons([]); }}>J'ai diffusé</button>
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13, color: T.text, marginBottom: 8 }}>
        <span><b>{nb.supportsGeneres}</b> support(s) généré(s) dont {nb.supportsDiffusables} diffusable(s)</span>
        <span><b>{nb.diffusionsReelles}</b> diffusion(s) réelle(s)</span>
      </div>
      <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}>Générer un support n'est pas le diffuser : une diffusion n'existe que si quelqu'un la déclare ici.</div>
      {reg.ok === false && <div style={{ fontSize: 12.5, color: ROUGE, marginBottom: 6 }}>Registre illisible : {reg.erreur}. Les compteurs ci-dessus ne sont pas fiables.</div>}
      {!garde.ok && <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 8 }}>{garde.raisons.join(" ")}</div>}
      {info && <div role="status" style={{ fontSize: 12.5, color: VERT, marginBottom: 8 }}>{info}</div>}
      {ouvert && garde.ok && (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: 12, marginBottom: 10, display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <div><label style={lab}>Canal</label>
            <select className="inv-inp" style={champ} value={saisie.canal} onChange={(e) => setSaisie((s) => ({ ...s, canal: e.target.value }))}>
              {CANAUX.map((c) => <option key={c} value={c}>{LIBELLES_CANAUX[c]}</option>)}
            </select></div>
          <div><label style={lab}>Nom du groupe / destinataire</label>
            <input className="inv-inp" style={champ} value={saisie.cible} onChange={(e) => setSaisie((s) => ({ ...s, cible: e.target.value }))} /></div>
          <div><label style={lab}>Date de diffusion</label>
            <input className="inv-inp" type="date" max={jour} style={champ} value={saisie.date} onChange={(e) => setSaisie((s) => ({ ...s, date: e.target.value }))} /></div>
          <div><label style={lab}>Support utilisé (diffusables uniquement)</label>
            <select className="inv-inp" style={champ} value={saisie.support_id || propose[0]?.id || ""} onChange={(e) => setSaisie((s) => ({ ...s, support_id: e.target.value }))}>
              {propose.map((s) => <option key={s.id} value={s.id}>{lib(s.id)}</option>)}
            </select></div>
          <div style={{ gridColumn: "1 / -1" }}><label style={lab}>Commentaire (facultatif)</label>
            <textarea className="inv-inp" rows={2} style={{ ...champ, resize: "vertical" }} value={saisie.commentaire} onChange={(e) => setSaisie((s) => ({ ...s, commentaire: e.target.value }))} /></div>
          {raisons.length > 0 && <div style={{ gridColumn: "1 / -1", fontSize: 12.5, color: ROUGE }}>{raisons.join(" ")}</div>}
          <div style={{ gridColumn: "1 / -1" }}><button className="inv-btn inv-btn-gold" disabled={occupe} onClick={enregistrer}>{occupe ? "Enregistrement…" : "Enregistrer la diffusion"}</button></div>
        </div>
      )}
      {fichiersFiges.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 4 }}>Supports diffusables</div>
          {fichiersFiges.map((s) => (
            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "4px 0", fontSize: 12.5 }}>
              <span style={{ color: T.text }}>{lib(s.id)}</span>
              {lienFichier(s) || <span style={{ color: T.textMuted }}>Aucun fichier conservé (trace seule)</span>}
            </div>
          ))}
        </div>
      )}
      {nb.diffusionsReelles === 0 ? <div style={{ fontSize: 13, color: T.textMuted }}>Aucune diffusion déclarée.</div>
        : diffusionsChronologiques(reg.diffusions).map((d) => (
          <div key={d.id} style={{ padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span style={{ color: T.text }}><b>{LIBELLES_CANAUX[d.canal] || d.canal}</b> · {d.cible} · {lib(d.support_id)}</span>
              <span style={{ color: T.textMuted, whiteSpace: "nowrap" }}>{dateFr(d.diffuse_le)} · {nomDe(d.diffuse_par)}</span>
            </div>
            {d.commentaire && <div style={{ color: T.textMuted }}>{d.commentaire}</div>}
          </div>
        ))}
    </div>
  );
}
