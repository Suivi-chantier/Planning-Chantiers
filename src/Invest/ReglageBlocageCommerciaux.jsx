// src/Invest/ReglageBlocageCommerciaux.jsx — Réglage de la date de blocage de
// la partie Invest pour les commerciaux (tâche 3b du projet
// docs/projets/crm-rigueur-commerciaux.md). Réglages Invest → Utilisateurs,
// page réservée aux administrateurs.
//
// Stockage : planning_config, clé « invest_blocage_commerciaux », valeur
// { date_bascule: "AAAA-MM-JJ" }. Les règles (lecture, date par défaut,
// validité) sont dans le module pur prospectionSuivi.mjs.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { CLE_CONFIG_BLOCAGE, DATE_BASCULE_DEFAUT, dateBasculeDepuisReglage, valeurReglageBlocage } from "./prospectionSuivi.js";

function fmt(d) {
  const s = String(d || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const [a, m, j] = s.split("-");
  return `${j}/${m}/${a}`;
}

export default function ReglageBlocageCommerciaux({ T }) {
  const [reglage, setReglage] = useState(null); // { date, source, avertissement }
  const [choix, setChoix] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState(null); // { ok, texte }

  const charger = useCallback(async () => {
    setReglage(null);
    const { data, error } = await supabase.from("planning_config").select("value").eq("key", CLE_CONFIG_BLOCAGE).maybeSingle();
    const r = dateBasculeDepuisReglage({ value: data?.value ?? null, error });
    setReglage(r);
    setChoix(r.date);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const enregistrer = async () => {
    const valeur = valeurReglageBlocage(choix);
    if (!valeur) { setMessage({ ok: false, texte: "Choisis une date valide." }); return; }
    setOccupe(true);
    const { error } = await supabase.from("planning_config")
      .upsert({ key: CLE_CONFIG_BLOCAGE, value: valeur, updated_at: new Date().toISOString() }, { onConflict: "key" });
    setOccupe(false);
    if (error) { setMessage({ ok: false, texte: `Non enregistré : ${error.message}` }); return; }
    setMessage({ ok: true, texte: `Enregistré : blocage à partir du ${fmt(valeur.date_bascule)}. Il s'applique à la prochaine ouverture de la partie Invest par chaque commercial.` });
    await charger();
  };

  return (
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "18px 18px", marginBottom: 18 }}>
      <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4, color: T.text }}>Blocage des commerciaux (prospects en retard)</div>
      <div style={{ color: T.textSub, fontSize: 13, marginBottom: 12, lineHeight: 1.5 }}>
        Avant cette date, l'écran « À mettre à jour » s'affiche mais peut être remis à plus tard. À partir de cette date,
        un commercial qui a des prospects en retard ou sans prochaine action n'a plus accès qu'à cet écran dans la partie
        Invest (consultation d'urgence d'une fiche en lecture seule possible, notée). Les autres rôles et la partie
        Rénovation ne sont jamais bloqués.
      </div>
      {!reglage && <div style={{ fontSize: 13, color: T.textSub }}>Chargement du réglage…</div>}
      {reglage && (
        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ fontSize: 13, color: T.text }}>
            Date actuelle : <b>{fmt(reglage.date)}</b>
            {reglage.source === "defaut" && <span style={{ color: T.textSub }}> (valeur par défaut : aucun réglage enregistré)</span>}
          </div>
          {reglage.source === "illisible" && (
            <div style={{ fontSize: 12.5, color: "#ef4444", fontWeight: 700 }}>
              Attention : {reglage.avertissement} ({fmt(DATE_BASCULE_DEFAUT)}).
            </div>
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input type="date" value={choix} onChange={(e) => { setChoix(e.target.value); setMessage(null); }}
              style={{ height: 34, padding: "0 8px", borderRadius: 6, border: `1px solid ${T.border}`, background: T.bg, color: T.text }} />
            <button type="button" disabled={occupe || !choix || choix === reglage.date} onClick={enregistrer}
              style={{ height: 34, padding: "0 14px", borderRadius: 6, border: "none", cursor: "pointer", background: T.accent, color: "white", fontWeight: 700, opacity: occupe || !choix || choix === reglage.date ? 0.6 : 1 }}>
              {occupe ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
          {message && <div style={{ fontSize: 12.5, fontWeight: 700, color: message.ok ? "#22c55e" : "#ef4444" }}>{message.texte}</div>}
        </div>
      )}
    </div>
  );
}
