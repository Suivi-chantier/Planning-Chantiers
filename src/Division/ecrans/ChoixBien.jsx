// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — choix d'un bien du Stock de biens de Profero Invest, pour une
// étude de découpe AVANT l'achat (tâche 5 du projet visite-terrain-plan-decoupe).
// Biens non archivés, recherche par référence ou adresse. Lecture seule
// (../visite/lectureVisiteBien.js), avec les droits de l'utilisateur : un compte
// sans accès au Stock de biens ne voit aucun bien, et l'écran le dit.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { listerBiensPourPlan } from "../visite/lectureVisiteBien.js";
import { filtrerBiens, libelleBien, adresseBien } from "../visite/repriseVisite.js";

export default function ChoixBien({ T, s, valeur = null, bienIdInitial = null, onChoisir }) {
  const [biens, setBiens] = useState({ charge: false, liste: [], erreur: null });
  const [recherche, setRecherche] = useState("");

  useEffect(() => {
    let actif = true;
    listerBiensPourPlan(supabase).then((r) => {
      if (!actif) return;
      setBiens({ charge: true, liste: r.biens, erreur: r.erreur });
      // Ouverture depuis la fiche d'un bien : il est choisi d'emblée.
      const initial = bienIdInitial ? r.biens.find((b) => b.id === bienIdInitial) : null;
      if (initial) onChoisir(initial);
    });
    return () => { actif = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const resultats = useMemo(() => filtrerBiens(biens.liste, recherche), [biens.liste, recherche]);

  if (!biens.charge) return <div style={s.vide}>Chargement des biens…</div>;
  if (biens.erreur) return <div style={s.erreur}>Biens illisibles ({biens.erreur}) : la liste ne peut pas être affichée.</div>;
  if (!biens.liste.length) {
    return <div style={s.vide} data-plan-v2-aucun-bien="">Aucun bien visible : il faut l'accès au Stock de biens de Profero Invest (ou aucun bien n'est en cours).</div>;
  }
  return (
    <div data-plan-v2-choix-bien="">
      {valeur ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{libelleBien(valeur)}</div>
            <div style={{ fontSize: 12, color: T.textMuted }}>{adresseBien(valeur) || "Adresse non renseignée"}</div>
          </div>
          <button onClick={() => onChoisir(null)} style={s.boutonDiscret}>Changer de bien</button>
        </div>
      ) : (
        <>
          {bienIdInitial && !biens.liste.some((b) => b.id === bienIdInitial) && (
            <div style={{ ...s.erreur, marginBottom: 8 }}>Le bien demandé n'est pas dans la liste (archivé ou non visible pour vous).</div>
          )}
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} style={{ ...s.input, maxWidth: 420 }}
            placeholder="Rechercher par référence ou adresse" data-plan-v2-recherche-bien=""/>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8, maxHeight: 320, overflowY: "auto" }}>
            {resultats.length === 0 ? <div style={s.vide}>Aucun bien ne correspond à la recherche.</div> : resultats.map((b) => (
              <button key={b.id} onClick={() => onChoisir(b)} style={{ ...s.boutonDiscret, textAlign: "left", padding: "8px 10px", color: T.text }}>
                <b>{libelleBien(b)}</b>{adresseBien(b) && b.reference_interne ? ` · ${adresseBien(b)}` : ""}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
