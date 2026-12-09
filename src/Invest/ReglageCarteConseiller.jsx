// src/Invest/ReglageCarteConseiller.jsx — fiche collaborateur (Réglages Invest → Utilisateurs) :
// « Carte espace client » du conseiller (tâches 6 et 6b du projet portail-client-invest).
//
// Ce que le client verra de son conseiller dans /espace-client : photo, téléphone professionnel,
// WhatsApp, page de réservation Google Agenda. Le nom vient de la fiche (« Nom complet »).
// Table invest_conseiller_cartes : lecture et écriture réservées aux administrateurs (règle en base).
// L'aperçu en bas du formulaire utilise le composant du client lui-même (CarteConseillerEcran).
//
// Photo : redimensionnée ici (320 px, JPEG) et rangée dans la fiche, pas dans le stockage : le
// client ne la reçoit que par la vue portail_conseiller, pour son seul conseiller.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import CarteConseiller from "../Portail/CarteConseillerEcran";
import { CSS_ESPACE } from "../Portail/PortailEcran";
import { etatSection } from "../Portail/portailVue";
import { validerCarteConseiller } from "../Portail/conseillerVue";

const COLONNES = "utilisateur_id,photo,telephone_pro,whatsapp,lien_rdv,modifie_le";
const VIDE = { photo: "", telephone_pro: "", whatsapp: "", lien_rdv: "" };

/** Lit une image et la réduit à 320 px de côté au plus (JPEG) : rend une adresse « data:image/jpeg;base64,… ». */
function reduirePhoto(fichier) {
  return new Promise((resolve, reject) => {
    if (!fichier || !/^image\/(jpeg|png|webp)$/.test(fichier.type)) { reject(new Error("Choisissez une image JPEG, PNG ou WebP.")); return; }
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      const cote = 320;
      const echelle = Math.min(1, cote / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * echelle); canvas.height = Math.round(img.height * echelle);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible.")); };
    img.src = url;
  });
}

export default function ReglageCarteConseiller({ T, utilisateur, monId }) {
  const [etat, setEtat] = useState("chargement"); // chargement | pret | erreur
  const [saisie, setSaisie] = useState(VIDE);
  const [message, setMessage] = useState(null); // { ok, texte }
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setEtat("chargement");
    const { data, error } = await supabase.from("invest_conseiller_cartes").select(COLONNES).eq("utilisateur_id", utilisateur.id).maybeSingle();
    if (error) { setEtat("erreur"); setMessage({ ok: false, texte: `Lecture impossible : ${error.message}` }); return; }
    setSaisie({ photo: data?.photo || "", telephone_pro: data?.telephone_pro || "", whatsapp: data?.whatsapp || "", lien_rdv: data?.lien_rdv || "" });
    setEtat("pret");
  }, [utilisateur.id]);
  useEffect(() => { charger(); }, [charger]);

  const verif = useMemo(() => validerCarteConseiller(saisie), [saisie]);
  const apercu = useMemo(() => etatSection({ error: null, data: [{ nom_complet: utilisateur.nom, photo: saisie.photo || null,
    telephone: verif.valeurs.telephone_pro, whatsapp: verif.valeurs.whatsapp, lien_rdv: verif.valeurs.lien_rdv }] }), [saisie, verif, utilisateur.nom]);

  const choisirPhoto = async (ev) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    try { const photo = await reduirePhoto(f); setSaisie((s) => ({ ...s, photo })); setMessage(null); }
    catch (e) { setMessage({ ok: false, texte: e.message }); }
  };

  const enregistrer = async () => {
    if (verif.erreurs.length) { setMessage({ ok: false, texte: verif.erreurs.join(" ") }); return; }
    setEnvoi(true);
    const { error } = await supabase.from("invest_conseiller_cartes").upsert({
      utilisateur_id: utilisateur.id, ...verif.valeurs, modifie_le: new Date().toISOString(), modifie_par_id: monId || null,
    }, { onConflict: "utilisateur_id" });
    setEnvoi(false);
    setMessage(error ? { ok: false, texte: `Enregistrement impossible : ${error.message}` } : { ok: true, texte: "Carte enregistrée : le client la voit dès sa prochaine visite." });
  };

  const label = { fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: T.textSub, display: "block", marginBottom: 6 };
  const input = { width: "100%", boxSizing: "border-box", background: T.input, border: `1.5px solid ${T.border}`, borderRadius: 6, padding: "8px 12px", color: T.text, fontFamily: "'Inter',sans-serif", fontSize: 13, outline: "none" };
  const aide = { fontSize: 12, color: T.textSub, marginTop: 4, lineHeight: 1.5 };

  if (etat === "chargement") return <div style={{ color: T.textSub, fontSize: 13, padding: "10px 0" }}>Chargement de la carte…</div>;
  if (etat === "erreur") return (
    <div style={{ color: "#e05c5c", fontSize: 13, padding: "10px 0" }}>
      {message?.texte || "Lecture impossible."} La carte espace client n'est peut-être pas encore installée en base.
      <button className="inv-btn inv-btn-out inv-btn-sm" style={{ marginLeft: 8 }} onClick={charger}>Réessayer</button>
    </div>
  );

  return (
    <div style={{ marginTop: 12, padding: "14px 16px", border: `1px solid ${T.border}`, borderRadius: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: T.text, marginBottom: 4 }}>Carte espace client</div>
      <div style={{ fontSize: 12, color: T.textSub, marginBottom: 14, lineHeight: 1.5 }}>
        Ce que voient les clients dont {utilisateur.nom || "ce collaborateur"} est le conseiller (dossier Invest). Nom affiché : celui de la fiche.
        Jamais l'e-mail, le rôle ni les accès.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 12 }}>
        <div>
          <label style={label}>Photo</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <label className="inv-btn inv-btn-out inv-btn-sm" style={{ cursor: "pointer" }}>
              {saisie.photo ? "Changer la photo" : "Ajouter une photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choisirPhoto} style={{ display: "none" }} />
            </label>
            {saisie.photo && <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setSaisie((s) => ({ ...s, photo: "" }))}>Retirer</button>}
          </div>
          <div style={aide}>Sans photo, le client voit les initiales dans un rond.</div>
        </div>
        <div>
          <label style={label}>Téléphone professionnel</label>
          <input style={input} value={saisie.telephone_pro} onChange={(e) => setSaisie((s) => ({ ...s, telephone_pro: e.target.value }))} placeholder="06 12 34 56 78" inputMode="tel" />
          <div style={aide}>Bouton « Appeler ». Vide : pas de bouton.</div>
        </div>
        <div>
          <label style={label}>WhatsApp</label>
          <input style={input} value={saisie.whatsapp} onChange={(e) => setSaisie((s) => ({ ...s, whatsapp: e.target.value }))} placeholder="33612345678" inputMode="tel" />
          <div style={aide}>Numéro international : indicatif du pays sans « + » ni 0 (33612345678 pour 06 12 34 56 78). Vide : pas de bouton.</div>
        </div>
        <div>
          <label style={label}>Page de réservation Google Agenda</label>
          <input style={input} value={saisie.lien_rdv} onChange={(e) => setSaisie((s) => ({ ...s, lien_rdv: e.target.value }))} placeholder="https://calendar.app.google/…" inputMode="url" />
          <div style={aide}>Google Agenda → Créer → Programme de rendez-vous ; lieu : appel téléphonique. Copier le lien de la page de réservation. Seuls les liens Google Agenda sont acceptés (jamais le calendrier iPhone).</div>
        </div>
      </div>
      {verif.erreurs.length > 0 && <div style={{ color: "#e05c5c", fontSize: 12, marginTop: 10 }}>{verif.erreurs.join(" ")}</div>}
      {message && <div style={{ color: message.ok ? "#50c878" : "#e05c5c", fontSize: 13, marginTop: 10 }}>{message.texte}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button className="inv-btn inv-btn-gold inv-btn-sm" onClick={enregistrer} disabled={envoi || verif.erreurs.length > 0}>{envoi ? "Enregistrement…" : "Enregistrer la carte"}</button>
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: T.textSub, margin: "16px 0 8px" }}>Aperçu : ce que voit le client</div>
      <div className="pc-racine" style={{ minHeight: 0, borderRadius: 16, padding: 12, maxWidth: 460 }}>
        <style>{CSS_ESPACE}</style>
        <CarteConseiller section={apercu} />
      </div>
    </div>
  );
}
