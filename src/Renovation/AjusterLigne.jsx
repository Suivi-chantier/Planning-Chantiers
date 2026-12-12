// ─── Modal « Ajuster cette ligne » ───────────────────────────────────────────
// Ajustements propres à UNE ligne du chiffrage, par-dessus l'ouvrage de la
// bibliothèque : texte du devis, heures par unité, quantités de matériaux
// (modifier, retirer, ajouter). Calcul : module pur ajustementsLigne.mjs.
//
// Seule CETTE ligne est réécrite. La bibliothèque, les autres lignes et les
// autres chiffrages ne sont jamais touchés. Le coefficient et le taux horaire
// restent ceux de la ligne (fenêtre « Conditions de vente de cette ligne »).
import React, { useMemo, useState } from "react";
import { supabase } from "../supabase";
import { FONT, RADIUS } from "../constants";
import { Icon, InputNombre } from "../ui";
import { Wrench, Check, X, AlertTriangle, Lock, RotateCcw, Trash2, Plus, Undo2 } from "lucide-react";
import ChoixMateriau from "./ChoixMateriau";
import { chiffrageModifiable } from "./conditionsChiffrage.mjs";
import {
  brouillonDepuisLigne, ajustementsDepuisBrouillon, calculerLigneAjustee,
  statutMateriau, lireAjustements,
} from "./ajustementsLigne.js";

const num = (v) => {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const fmtEur2 = (n) => n == null ? "—" : `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const fmtPct = (n) => n == null ? "—" : `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
const fmtNb = (n) => n == null ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

// Signature des ajustements (sans dates ni base) pour savoir si quelque chose change.
const signature = (a) => !a ? "" : JSON.stringify({
  h: a.heures_unitaires ?? null, t: a.texte ?? null,
  m: Object.keys(a.materiaux || {}).sort().map(k => [k, num(a.materiaux[k].quantite)]),
});

const COULEURS = { base: null, modifie: "#4db8ff", retire: "#e15a5a", ajoute: "#22c55e" };
const LIBELLES = { base: "", modifie: "modifié", retire: "retiré", ajoute: "ajouté" };

export default function AjusterLigne({ T, acc, projet, ligne, materiaux = [], onEnregistre, onClose }) {
  const verrou = chiffrageModifiable(projet);
  const [brouillon, setBrouillon] = useState(() => brouillonDepuisLigne(ligne));
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [ajoutId, setAjoutId] = useState("");

  const { ajustements, erreurs: erreursSaisie } = useMemo(() => ajustementsDepuisBrouillon(brouillon), [brouillon]);
  const calcul = useMemo(
    () => erreursSaisie.length ? null : calculerLigneAjustee(ligne, ajustements),
    [ligne, ajustements, erreursSaisie]);
  const change = signature(ajustements) !== signature(lireAjustements(ligne));
  const q = num(ligne?.quantite) ?? 0;
  const base = brouillon.base;
  const deltaH = num(brouillon.heures) != null && base.cadence != null ? num(brouillon.heures) - base.cadence : null;
  const desactive = !verrou.ok || busy;
  const peutEnregistrer = verrou.ok && !busy && change && !!calcul?.possible;

  const majMateriau = (id, patch) => setBrouillon(b => ({ ...b, materiaux: b.materiaux.map(m => m.materiau_id === id ? { ...m, ...patch } : m) }));
  const enleverAjout = (id) => setBrouillon(b => ({ ...b, materiaux: b.materiaux.filter(m => m.materiau_id !== id) }));
  const ajouterMateriau = (id) => {
    setAjoutId("");
    if (!id) return;
    const existant = brouillon.materiaux.find(m => m.materiau_id === String(id));
    if (existant) {   // déjà dans l'ouvrage : on le rétablit / augmente plutôt que de le doubler
      if (!num(existant.quantite)) majMateriau(existant.materiau_id, { quantite: existant.quantiteBase || 1 });
      return;
    }
    const m = materiaux.find(x => String(x.id) === String(id));
    if (!m) return;
    setBrouillon(b => ({ ...b, materiaux: [...b.materiaux, {
      materiau_id: String(m.id), nom: m.nom || "", unite: m.unite || "", prix_unitaire: num(m.prix_unitaire), quantiteBase: null, quantite: 1,
    }] }));
  };
  const toutRemettre = () => setBrouillon({
    base, texte: base.texte, heures: base.cadence,
    materiaux: base.materiaux.map(m => ({ ...m, quantiteBase: m.quantite })),
  });

  async function enregistrer() {
    if (!peutEnregistrer) return;
    setBusy(true); setErreur(null);
    try {
      const { data: u } = await supabase.auth.getUser();
      const date = new Date().toISOString();
      const aj = ajustements ? { ...ajustements, modifie_le: date, modifie_par: u?.user?.email || null } : null;
      const res = calculerLigneAjustee(ligne, aj, { date });
      if (!res.possible) { setErreur(res.erreurs.join(" · ")); return; }
      const patch = { ...res.patch, updated_at: date };
      const { data, error } = await supabase.from("profero_ouvrages_selectionnes")
        .update(patch).eq("id", ligne.id).eq("projet_id", ligne.projet_id).select().maybeSingle();   // UNIQUEMENT cette ligne
      if (error) { setErreur(/ajustements_ligne/.test(error.message || "") ? "La base n'est pas encore prête pour les ajustements de ligne (colonne ajustements_ligne absente)." : `Enregistrement impossible : ${error.message}`); return; }
      if (!data) { setErreur("Enregistrement refusé : ligne introuvable ou non modifiable."); return; }
      onEnregistre && onEnregistre(data);
      onClose && onClose();
    } finally {
      setBusy(false);
    }
  }

  // ─── Styles ────────────────────────────────────────────────────────────────
  const champ = { padding: "7px 10px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: FONT.sm.size, fontFamily: "inherit" };
  const btnP = { display: "inline-flex", alignItems: "center", gap: 6, background: acc.accent, color: acc.onAccent, border: "none", borderRadius: RADIUS.md, padding: "9px 18px", fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer" };
  const btnS = { display: "inline-flex", alignItems: "center", gap: 5, background: "transparent", color: T.textSub, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "5px 9px", fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 600, cursor: "pointer" };
  const note = (couleur) => ({ marginTop: 10, padding: "8px 10px", borderRadius: RADIUS.md, background: `${couleur}1a`, border: `1px solid ${couleur}55`, color: couleur, fontSize: FONT.xs.size + 1, fontWeight: 600, display: "flex", alignItems: "flex-start", gap: 8, lineHeight: 1.5 });
  const lbl = { fontSize: FONT.xs.size, fontWeight: 700, color: T.textSub, textTransform: "uppercase", letterSpacing: .5, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 };
  const cell = { padding: "5px 6px", borderBottom: `1px solid ${T.sectionDivider || T.border}`, fontSize: FONT.xs.size + 1, verticalAlign: "middle" };

  const ligneComparaison = (label, a, b, fort = false) => (
    <tr>
      <td style={{ padding: "6px 8px", color: T.textSub, borderBottom: `1px solid ${T.sectionDivider || T.border}` }}>{label}</td>
      <td style={{ padding: "6px 8px", textAlign: "right", color: T.textMuted, textDecoration: a === b ? "none" : "line-through", borderBottom: `1px solid ${T.sectionDivider || T.border}` }}>{a}</td>
      <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: fort ? 900 : 800, color: a === b ? T.textMuted : T.text, borderBottom: `1px solid ${T.sectionDivider || T.border}` }}>{b}</td>
    </tr>
  );
  const av = calcul?.avant, ap = calcul?.apres;
  const texteModifie = brouillon.texte.trim() !== base.texte;

  return (
    <div className="fenetre-mobile-fond" onClick={() => !busy && onClose && onClose()} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(4px)" }}>
      <div className="fenetre-mobile" onClick={e => e.stopPropagation()} style={{ background: T.modal, borderRadius: RADIUS.xl, padding: 24, width: "100%", maxWidth: 860, maxHeight: "92vh", overflowY: "auto", border: `1px solid ${T.border}`, boxShadow: "0 24px 60px rgba(0,0,0,0.5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <div style={{ width: 40, height: 40, borderRadius: RADIUS.md, flexShrink: 0, background: acc.bg10, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon as={Wrench} size={18} /></div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>Ajuster cette ligne</div>
            <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {ligne?.code_ouvrage ? `${ligne.code_ouvrage} · ` : ""}{ligne?.zone || ""}{q ? ` · quantité ${fmtNb(q)} ${ligne?.unite || ""}` : ""}
            </div>
          </div>
          <button type="button" onClick={() => onClose && onClose()} style={{ ...btnS, padding: "6px 8px" }}><Icon as={X} size={12} /></button>
        </div>

        {!verrou.ok && <div style={note("#e15a5a")}><Icon as={Lock} size={12} /> <span>Chiffrage signé : ses lignes ne sont plus modifiables.</span></div>}
        {verrou.ok && verrou.avertissements.map((a, i) => (
          <div key={i} style={note("#f5a623")}><Icon as={AlertTriangle} size={12} /> <span>{a.replace("les nouvelles conditions ne s'appliquent", "les ajustements ne s'appliquent")}</span></div>
        ))}

        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: T.textMuted, lineHeight: 1.5 }}>
          L'ouvrage de la bibliothèque sert de base. Les changements faits ici ne concernent <strong style={{ color: T.textSub }}>que cette ligne</strong> : la bibliothèque, les autres lignes et les autres chiffrages ne bougent pas.
        </div>

        {/* ── Texte du devis ── */}
        <div style={{ marginTop: 16 }}>
          <div style={lbl}>
            Texte de la ligne sur le devis
            {texteModifie && <button type="button" disabled={desactive} onClick={() => setBrouillon(b => ({ ...b, texte: base.texte }))} style={{ ...btnS, padding: "2px 7px", textTransform: "none", letterSpacing: 0 }}><Icon as={Undo2} size={10} /> Texte de l'ouvrage</button>}
          </div>
          <textarea value={brouillon.texte} disabled={desactive} onChange={e => setBrouillon(b => ({ ...b, texte: e.target.value }))} rows={4}
            style={{ ...champ, width: "100%", boxSizing: "border-box", resize: "vertical", lineHeight: 1.45, borderColor: brouillon.texte.trim() ? (texteModifie ? COULEURS.modifie : T.border) : "#e15a5a" }} />
          <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 4 }}>Le code {ligne?.code_ouvrage || "de l'ouvrage"} est conservé devant le texte.</div>
        </div>

        {/* ── Heures ── */}
        <div style={{ marginTop: 16 }}>
          <div style={lbl}>Main-d'œuvre</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={desactive} onClick={() => setBrouillon(b => ({ ...b, heures: Math.max(0, (num(b.heures) ?? 0) - 1) }))} style={btnS}>− 1 h</button>
            <InputNombre valeur={brouillon.heures ?? ""} onValeur={(v) => setBrouillon(b => ({ ...b, heures: v }))} disabled={desactive} min="0" step="0.25"
              style={{ ...champ, width: 110, textAlign: "center", fontWeight: 800, borderColor: num(brouillon.heures) > 0 ? (deltaH ? COULEURS.modifie : T.border) : "#e15a5a" }} />
            <button type="button" disabled={desactive} onClick={() => setBrouillon(b => ({ ...b, heures: (num(b.heures) ?? 0) + 1 }))} style={btnS}>+ 1 h</button>
            <span style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>heures par {ligne?.unite && ligne.unite !== "U" ? ligne.unite : "unité"}</span>
            <span style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>· ouvrage : {fmtNb(base.cadence)} h</span>
            {deltaH ? (
              <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: COULEURS.modifie }}>
                {deltaH > 0 ? "+" : "−"} {fmtNb(Math.abs(deltaH))} h / unité{q ? ` · ${deltaH > 0 ? "+" : "−"} ${fmtNb(Math.abs(deltaH * q))} h sur la ligne` : ""}
              </span>
            ) : null}
          </div>
        </div>

        {/* ── Matériaux ── */}
        <div style={{ marginTop: 16 }}>
          <div style={lbl}>Matériaux (quantités pour 1 {ligne?.unite && ligne.unite !== "U" ? ligne.unite : "unité"} d'ouvrage)</div>
          <div style={{ maxHeight: 300, overflowY: "auto", border: `1px solid ${T.border}`, borderRadius: RADIUS.md }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{["Matériau", "Ouvrage", "Cette ligne", "Prix u.", ""].map((h, i) => (
                <th key={i} style={{ ...cell, position: "sticky", top: 0, background: T.modal, textAlign: i === 0 ? "left" : "right", fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 700, textTransform: "uppercase" }}>{h}</th>
              ))}</tr></thead>
              <tbody>
                {brouillon.materiaux.length === 0 && (
                  <tr><td colSpan={5} style={{ ...cell, color: T.textMuted }}>Aucun matériau : main-d'œuvre seule.</td></tr>
                )}
                {brouillon.materiaux.map(m => {
                  const st = statutMateriau(m);
                  const c = COULEURS[st];
                  return (
                    <tr key={m.materiau_id} style={{ opacity: st === "retire" ? .6 : 1 }}>
                      <td style={{ ...cell, color: T.text, textDecoration: st === "retire" ? "line-through" : "none" }}>
                        {m.nom || m.materiau_id}{m.unite ? <span style={{ color: T.textMuted }}> · {m.unite}</span> : null}
                        {c && <span style={{ marginLeft: 6, fontSize: FONT.xs.size - 1, fontWeight: 800, color: c, border: `1px solid ${c}66`, borderRadius: RADIUS.sm, padding: "0 5px", textDecoration: "none", display: "inline-block" }}>{LIBELLES[st]}</span>}
                      </td>
                      <td style={{ ...cell, textAlign: "right", color: T.textMuted }}>{m.quantiteBase == null ? "—" : fmtNb(m.quantiteBase)}</td>
                      <td style={{ ...cell, textAlign: "right" }}>
                        <InputNombre valeur={m.quantite ?? ""} onValeur={(v) => majMateriau(m.materiau_id, { quantite: v })} disabled={desactive} min="0" step="1"
                          style={{ ...champ, width: 90, padding: "4px 6px", textAlign: "right", fontWeight: 700, borderColor: c ? `${c}aa` : T.border }} />
                      </td>
                      <td style={{ ...cell, textAlign: "right", color: T.textMuted, whiteSpace: "nowrap" }}>{fmtEur2(m.prix_unitaire)}</td>
                      <td style={{ ...cell, textAlign: "right", whiteSpace: "nowrap" }}>
                        {st === "ajoute" ? (
                          <button type="button" disabled={desactive} title="Enlever ce matériau ajouté" onClick={() => enleverAjout(m.materiau_id)} style={{ ...btnS, padding: "3px 6px" }}><Icon as={Trash2} size={11} /></button>
                        ) : st === "base" ? (
                          <button type="button" disabled={desactive} title="Retirer ce matériau de cette ligne" onClick={() => majMateriau(m.materiau_id, { quantite: 0 })} style={{ ...btnS, padding: "3px 6px" }}><Icon as={Trash2} size={11} /></button>
                        ) : (
                          <button type="button" disabled={desactive} title="Revenir à la quantité de l'ouvrage" onClick={() => majMateriau(m.materiau_id, { quantite: m.quantiteBase })} style={{ ...btnS, padding: "3px 6px" }}><Icon as={Undo2} size={11} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {verrou.ok && (
            <div style={{ marginTop: 8 }}>
              <div style={{ ...lbl, marginBottom: 4 }}><Icon as={Plus} size={10} /> Ajouter un matériau</div>
              <ChoixMateriau materiaux={materiaux} value={ajoutId} onChange={ajouterMateriau} T={T} placeholder="Chercher un matériau de la bibliothèque à ajouter à cette ligne…" />
            </div>
          )}
        </div>

        {erreursSaisie.map((e, i) => <div key={i} style={note("#e15a5a")}><Icon as={AlertTriangle} size={12} /> <span>{e}</span></div>)}
        {calcul && !calcul.possible && calcul.erreurs.map((e, i) => <div key={i} style={note("#e15a5a")}><Icon as={AlertTriangle} size={12} /> <span>{e}</span></div>)}

        {/* ── Avant / après ── */}
        {calcul?.possible && (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size, marginTop: 14 }}>
            <thead><tr>{["", "Actuel", change ? "Après enregistrement" : "Inchangé"].map((h, i) => (
              <th key={i} style={{ textAlign: i === 0 ? "left" : "right", fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: .6, padding: "4px 8px", borderBottom: `1px solid ${T.border}` }}>{h}</th>
            ))}</tr></thead>
            <tbody>
              {ligneComparaison("Heures / unité", `${fmtNb(av.heures)} h`, `${fmtNb(ap.heures)} h`)}
              {ligneComparaison(`Heures de la ligne (× ${fmtNb(q)})`, `${fmtNb(av.heures != null ? av.heures * q : null)} h`, `${fmtNb(ap.heures * q)} h`)}
              {ligneComparaison("Coût matériaux / unité", fmtEur2(av.coutMateriaux), fmtEur2(ap.coutMateriaux))}
              {ligneComparaison(`Prix de vente HT / ${ligne?.unite || "u"}`, fmtEur2(av.prix), fmtEur2(ap.prix), true)}
              {ligneComparaison("Marge", fmtPct(av.margePct), fmtPct(ap.margePct))}
              {ligneComparaison(`Total de la ligne (× ${fmtNb(q)})`, fmtEur2(av.prix != null ? av.prix * q : null), fmtEur2(ap.prix * q), true)}
            </tbody>
          </table>
        )}
        {calcul?.possible && (
          <div style={{ marginTop: 8, fontSize: FONT.xs.size + 1, color: T.textMuted, lineHeight: 1.5 }}>
            Même calcul que le reste du chiffrage, avec le coefficient ({fmtNb(ligne?.coef_vente)}) et le taux horaire ({fmtEur2(ligne?.taux_horaire_vente)} / h) de cette ligne. Les prix des matériaux sont ceux figés sur la ligne.
          </div>
        )}

        {erreur && <div style={note("#e15a5a")}><Icon as={AlertTriangle} size={12} /> <span>{erreur}</span></div>}

        <div style={{ display: "flex", gap: 10, marginTop: 16, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" disabled={desactive} onClick={toutRemettre} title="Annuler tous les ajustements : la ligne redevient l'ouvrage de la bibliothèque (texte, heures, matériaux)" style={btnS}><Icon as={RotateCcw} size={11} /> Tout remettre comme l'ouvrage</button>
          <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
            <button type="button" disabled={busy} onClick={() => onClose && onClose()} style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "9px 18px", color: T.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer" }}>Annuler</button>
            <button type="button" disabled={!peutEnregistrer} onClick={enregistrer} style={{ ...btnP, opacity: peutEnregistrer ? 1 : .45, cursor: peutEnregistrer ? "pointer" : "not-allowed" }}>
              <Icon as={Check} size={13} /> {busy ? "Enregistrement…" : "Enregistrer sur cette ligne"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
