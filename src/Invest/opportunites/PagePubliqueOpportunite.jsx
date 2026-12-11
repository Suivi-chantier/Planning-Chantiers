// src/Invest/opportunites/PagePubliqueOpportunite.jsx — section « Page publique »
// du détail d'une opportunité (tâche 17) : interrupteur, copie du lien, lien
// régénérable (l'ancien cesse aussitôt de fonctionner).
// Tâche 7 réseaux : lien par réseau (`/o/<jeton>?c=linkedin`, facebook, instagram,
// whatsapp, email) en plus du lien simple ; une demande arrivée par ce lien porte
// la provenance du réseau dans « Demandes reçues » (liste fermée : canalLien.mjs).
// Règles dans pagePublique.mjs / pagePubliqueFigee.mjs ; ici, affichage et base.
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { genererJeton, jetonValide, lienPublic, LONGUEUR_JETON, etatApercuLien } from "./pagePublique.js";
import { chargerSupportsImages } from "./registreSupabase.js";
import { peutActiverPagePublique } from "./pagePubliqueFigee.js";
import { aujourdhui } from "./detailOpportunite.js";
import { liensParCanal, CANAL_PAGE } from "./canalLien.js";

const msg = (e) => e?.message || "Erreur inconnue";
const nouveauJeton = () => genererJeton(globalThis.crypto.getRandomValues(new Uint8Array(LONGUEUR_JETON)));

export default function PagePubliqueOpportunite({ T, opp, courante, utilisateur, rafraichir, version: cle }) {
  const [occupe, setOccupe] = useState(false);
  const [info, setInfo] = useState("");
  const [erreur, setErreur] = useState("");
  const [canal, setCanal] = useState(CANAL_PAGE); // lien choisi : simple ou par réseau (tâche 7 réseaux)
  // Aperçu du lien (réseaux sociaux, tâche 2) : même choix que le serveur (`etatApercuLien` → `choisirSupportApercu`).
  const [apercu, setApercu] = useState(null); // null = lecture en cours ; { inconnu: true } = registre illisible

  useEffect(() => {
    let vivant = true;
    chargerSupportsImages(supabase, opp.id, opp.version_courante_id).then((r) => {
      if (!vivant) return;
      setApercu(r.ok ? etatApercuLien(r.supports, { opportuniteId: opp.id, versionCouranteId: opp.version_courante_id }) : { inconnu: true });
    });
    return () => { vivant = false; };
  }, [opp.id, opp.version_courante_id, cle]);

  const garde = peutActiverPagePublique({ opportunite: opp, version: courante, aujourdhui: aujourdhui() });
  const active = opp.page_active === true;
  const lienSimple = active ? lienPublic(window.location.origin, opp.page_jeton) : "";
  const liens = liensParCanal(lienSimple);
  const choix = liens.find((l) => l.canal === canal) || liens[0] || null;
  const lien = choix ? choix.lien : "";

  const ecrire = async (patch, action) => {
    setOccupe(true); setErreur(""); setInfo("");
    const { error } = await supabase.from("invest_opportunites").update(patch).eq("id", opp.id);
    if (error) { setErreur(`La base a refusé : ${msg(error)}`); setOccupe(false); return false; }
    // Le journal ne contient jamais le jeton.
    await supabase.from("invest_opportunite_evenements").insert({ opportunite_id: opp.id, type: "page_publique", detail: { action, version: courante?.numero ?? null }, auteur: utilisateur?.id || null });
    setOccupe(false); rafraichir?.();
    return true;
  };

  const basculer = async () => {
    if (active) { await ecrire({ page_active: false }, "desactivee"); return; }
    if (!garde.ok) { setErreur(garde.raisons.join(" ")); return; }
    const jeton = jetonValide(opp.page_jeton) ? opp.page_jeton : nouveauJeton();
    if (await ecrire({ page_active: true, page_jeton: jeton }, "activee")) setInfo("Page publique activée. Copiez le lien pour le partager.");
  };

  const regenerer = async () => {
    if (!window.confirm("Générer un nouveau lien ? L'ancien lien cessera immédiatement de fonctionner, partout où il a été partagé.")) return;
    if (await ecrire({ page_jeton: nouveauJeton() }, "jeton_regenere")) setInfo("Nouveau lien généré : l'ancien ne fonctionne plus.");
  };

  const copier = async () => {
    const quoi = !choix || choix.canal === CANAL_PAGE ? "Lien copié." : `Lien ${choix.libelle} copié : les demandes arrivées par ce lien porteront la provenance « ${choix.libelle} ».`;
    try { await navigator.clipboard.writeText(lien); setInfo(quoi); } catch { setInfo("Copie impossible : sélectionnez le lien et copiez-le à la main."); }
  };

  const bouton = { padding: "7px 12px", fontSize: 13 };
  return (
    <div data-section="Page publique" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text }}>Page publique</div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: T.text, cursor: occupe ? "default" : "pointer" }}>
          <input type="checkbox" role="switch" checked={active} disabled={occupe || (!active && !garde.ok)} onChange={basculer} />
          {active ? "Activée" : "Désactivée"}
        </label>
      </div>
      <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.45 }}>
        Page sans connexion, accessible par un lien secret. Elle montre seulement la ville et le secteur, les photos, les chiffres clés avec leur nature, les points forts et la mention prévisionnelle. Jamais l'adresse, le vendeur, l'agence, le prix négocié ni les notes.
      </div>
      {apercu && (
        <div data-apercu-lien style={{ marginTop: 8, fontSize: 12.5, color: apercu.inconnu ? "#dc2626" : apercu.paysage ? "#16a34a" : T.textMuted }}>
          {apercu.inconnu ? "Aperçu du lien : état inconnu (le registre des supports n'a pas pu être lu)." : apercu.texte}
        </div>
      )}
      {!active && !garde.ok && <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12.5, color: "#d97706" }}>{garde.raisons.map((r) => <li key={r}>{r}</li>)}</ul>}
      {active && !garde.ok && <div style={{ marginTop: 8, fontSize: 12.5, color: "#dc2626" }}>La page est activée mais n'est plus visible du public ({garde.raisons.join(" ")}). Les visiteurs voient « page non disponible ».</div>}
      {active && lien && (
        <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: T.textMuted }}>
            Lien pour
            <select data-lien-reseau value={choix?.canal || CANAL_PAGE} onChange={(e) => { setCanal(e.target.value); setInfo(""); }} style={{ padding: "6px 8px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.input, color: T.text, fontSize: 12.5 }}>
              {liens.map((l) => <option key={l.canal} value={l.canal}>{l.libelle}</option>)}
            </select>
          </label>
          <input readOnly value={lien} onFocus={(e) => e.target.select()} style={{ flex: "1 1 260px", minWidth: 0, padding: "7px 10px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.input, color: T.text, fontSize: 12.5 }} />
          <button type="button" className="inv-btn inv-btn-out" style={bouton} onClick={copier}>Copier le lien</button>
          <button type="button" className="inv-btn inv-btn-out" style={bouton} disabled={occupe} onClick={regenerer}>Régénérer le lien</button>
        </div>
      )}
      {active && lien && <div style={{ marginTop: 6, fontSize: 12, color: T.textMuted }}>Un lien par réseau indique, dans « Demandes reçues », d'où vient chaque demande (« Provenance : LinkedIn »). Instagram : à placer dans la bio ou en message privé (les liens d'une légende ne sont pas cliquables).</div>}
      {info && <div style={{ marginTop: 8, fontSize: 12.5, color: "#16a34a" }}>{info}</div>}
      {erreur && <div style={{ marginTop: 8, fontSize: 12.5, color: "#dc2626" }}>{erreur}</div>}
    </div>
  );
}
