// src/Invest/opportunites/supports/ReglagesModeles.jsx — réglages des modèles de
// supports, réservés à l'administrateur (tâche 10). Variante de la fiche,
// mentions par défaut, coordonnées commerciales, durée de validité.
// Stockés dans planning_config, clé « opportunites_modeles ».
import React, { useEffect, useState } from "react";
import { supabase } from "../../../supabase";
import { VARIANTES_FICHE, DUREE_VALIDITE_MIN, DUREE_VALIDITE_MAX, ACCOMPAGNEMENT_MAX } from "./reglagesModeles.js";
import { lireReglages, enregistrerReglages } from "./reglagesSupabase.js";
import { MENTION_PREVISIONNELLE } from "../../ficheClientInvestisseur.js";

const ROUGE = "#dc2626", VERT = "#16a34a";
const lib = (T) => ({ fontSize: 11, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 });

export default function ReglagesModeles({ T, onClose }) {
  const [saisie, setSaisie] = useState(null);
  const [mentions, setMentions] = useState("");
  const [erreurs, setErreurs] = useState([]);
  const [ok, setOk] = useState(false);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    let v = true;
    lireReglages(supabase).then((r) => {
      if (!v) return;
      if (!r.disponible) setErreurs(["Les réglages n'ont pas pu être lus : modifier risquerait d'écraser les réglages existants. Réessayez dans un instant."]);
      setSaisie(r); setMentions(r.mentions_defaut.join("\n"));
    });
    return () => { v = false; };
  }, []);

  if (!saisie) return <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 16 }}>Chargement des réglages…</div>;
  const maj = (patch) => { setOk(false); setSaisie((s) => ({ ...s, ...patch })); };
  const champ = { width: "100%", textAlign: "left" };

  const enregistrer = async () => {
    setOccupe(true); setErreurs([]); setOk(false);
    const r = await enregistrerReglages(supabase, { ...saisie, mentions_defaut: mentions.split(/\r?\n/) });
    setOccupe(false);
    if (!r.ok) { setErreurs(r.erreurs); return; }
    setSaisie({ ...r.valeur, disponible: true }); setMentions(r.valeur.mentions_defaut.join("\n")); setOk(true);
  };

  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, padding: "16px 18px", marginBottom: 18, background: T.surface || T.card }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", marginBottom: 4 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: T.text }}>Réglages des modèles de supports</div>
        <button className="inv-btn inv-btn-out inv-btn-sm" onClick={onClose}>Fermer</button>
      </div>
      <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 12 }}>
        Réservé à l'administrateur. Ces réglages s'appliquent aux supports des prochaines validations ; une version déjà validée garde les siens.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        <div>
          <label style={lib(T)}>Variante de la fiche commerciale</label>
          <select className="inv-sel" style={champ} value={saisie.variante_fiche} onChange={(e) => maj({ variante_fiche: e.target.value })}>
            {VARIANTES_FICHE.map((v) => <option key={v.valeur} value={v.valeur}>{v.libelle}</option>)}
          </select>
        </div>
        <div>
          <label style={lib(T)}>Durée de validité d'une version ({DUREE_VALIDITE_MIN} à {DUREE_VALIDITE_MAX} jours)</label>
          <input className="inv-inp" inputMode="numeric" style={champ} value={saisie.duree_validite_jours} onChange={(e) => maj({ duree_validite_jours: e.target.value === "" ? "" : Number(e.target.value) })} />
        </div>
        <div>
          <label style={lib(T)}>Contact commercial · nom</label>
          <input className="inv-inp" style={champ} value={saisie.coordonnees.nom} onChange={(e) => maj({ coordonnees: { ...saisie.coordonnees, nom: e.target.value } })} />
        </div>
        <div>
          <label style={lib(T)}>Contact commercial · téléphone</label>
          <input className="inv-inp" inputMode="tel" style={champ} value={saisie.coordonnees.telephone} onChange={(e) => maj({ coordonnees: { ...saisie.coordonnees, telephone: e.target.value } })} />
        </div>
        <div>
          <label style={lib(T)}>Contact commercial · e-mail</label>
          <input className="inv-inp" inputMode="email" style={champ} value={saisie.coordonnees.email} onChange={(e) => maj({ coordonnees: { ...saisie.coordonnees, email: e.target.value } })} />
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <label style={lib(T)}>Mentions par défaut (une par ligne), ajoutées à tous les supports</label>
        <textarea className="inv-inp" rows={3} style={{ ...champ, resize: "vertical" }} value={mentions} onChange={(e) => { setOk(false); setMentions(e.target.value); }} />
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>La mention prévisionnelle est toujours ajoutée et ne peut pas être retirée : « {MENTION_PREVISIONNELLE} »</div>
      </div>
      <div style={{ marginTop: 14 }}>
        <label style={lib(T)}>Texte de la page « Accompagnement Profero Invest » du mémorandum ({ACCOMPAGNEMENT_MAX} caractères au plus)</label>
        <textarea className="inv-inp" rows={6} maxLength={ACCOMPAGNEMENT_MAX} style={{ ...champ, resize: "vertical" }} value={saisie.accompagnement_texte} onChange={(e) => maj({ accompagnement_texte: e.target.value })} />
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>Un texte sobre, sans promesse de résultat. Laissé vide, le texte par défaut est utilisé.</div>
      </div>
      {erreurs.length > 0 && <div role="alert" style={{ color: ROUGE, fontSize: 13, marginTop: 10 }}>{erreurs.map((e) => <div key={e}>{e}</div>)}</div>}
      {ok && <div role="status" style={{ color: VERT, fontSize: 13, marginTop: 10 }}>Réglages enregistrés.</div>}
      <button className="inv-btn inv-btn-gold" style={{ marginTop: 12 }} disabled={occupe || saisie.disponible === false} onClick={enregistrer}>{occupe ? "Enregistrement…" : "Enregistrer les réglages"}</button>
    </div>
  );
}
