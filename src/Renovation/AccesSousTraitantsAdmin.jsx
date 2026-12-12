// Réglages > Personnes & accès > Accès sous-traitants (projet « Chantiers
// sous-traités », tâche 11). Réservé aux administrateurs (sous-onglet affiché
// seulement si role = admin, comme « Utilisateurs » ; la table
// sous_traitant_comptes n'est lisible et modifiable que par un admin).
//
// Un sous-traitant n'a JAMAIS de fiche dans la liste des utilisateurs
// (décision de François du 12/12/2026) : cet écran n'écrit rien dans
// `utilisateurs`. Création : Edge Function admin-sous-traitants. Désactivation /
// réactivation : écriture directe de sous_traitant_comptes.actif (le
// déclencheur de la base coupe aussitôt les sessions). Nouveau mot de passe :
// action set_password existante de admin-users-local.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { FONT, RADIUS } from "../constants";
import { Icon } from "../ui";
import { Plus, X, Check, AlertTriangle, KeyRound, HardHat } from "lucide-react";
import {
  MODES_CONNEXION, LIBELLES_MODE_CONNEXION, MOT_DE_PASSE_MIN,
  validerCreation, ligneAcces, trierAcces, changementActif, messageCreation, motDePasseRedefinissable,
} from "./accesSousTraitants.js";

const VIDE = { fournisseur_id: "", nom: "", mode: "email_mdp", email: "", identifiant: "", password: "" };

export default function AccesSousTraitantsAdmin({ T, acc, appelerFonction }) {
  const [comptes, setComptes]       = useState([]);
  const [fiches, setFiches]         = useState([]);
  const [connexions, setConnexions] = useState(null);   // null = non disponibles
  const [erreurConnexions, setErreurConnexions] = useState("");
  const [loading, setLoading]       = useState(true);
  const [succes, setSucces]         = useState("");
  const [erreur, setErreur]         = useState("");
  const [showForm, setShowForm]     = useState(false);
  const [draft, setDraft]           = useState(VIDE);
  const [saving, setSaving]         = useState(false);
  const [enCours, setEnCours]       = useState(null);   // id de la ligne en cours de bascule
  const [mdpPour, setMdpPour]       = useState(null);   // ligne dont on redéfinit le mot de passe
  const [nouveauMdp, setNouveauMdp] = useState("");

  const flash = (type, msg) => {
    if (type === "ok") { setSucces(msg); setErreur(""); setTimeout(() => setSucces(""), 6000); }
    else               { setErreur(msg); setSucces(""); setTimeout(() => setErreur(""), 8000); }
  };

  const charger = async () => {
    setLoading(true);
    const [{ data: cs, error: e1 }, { data: fs, error: e2 }] = await Promise.all([
      supabase.from("sous_traitant_comptes").select("*"),
      supabase.from("fournisseurs").select("id, nom, est_sous_traitant").order("nom"),
    ]);
    if (e1 || e2) flash("err", "Chargement impossible : " + (e1 || e2).message);
    setComptes(cs || []);
    setFiches(fs || []);
    setLoading(false);
    // Adresse / identifiant et mode de connexion : lus côté serveur (Auth).
    try {
      const r = await appelerFonction("admin-sous-traitants", { action: "lister" });
      setConnexions(r.connexions || {}); setErreurConnexions("");
    } catch (e) {
      setConnexions(null);
      setErreurConnexions(e.message || "service indisponible");
    }
  };
  useEffect(() => { charger(); }, []);

  const fichesParId = useMemo(() => Object.fromEntries(fiches.map(f => [f.id, f])), [fiches]);
  const fichesSousTraitants = fiches.filter(f => f.est_sous_traitant === true);
  const lignes = useMemo(() => trierAcces(comptes.map(c => ligneAcces(c, {
    fiche: fichesParId[c.fournisseur_id] || null,
    auth: connexions ? connexions[c.id] || null : null,
  }))), [comptes, fichesParId, connexions]);

  const creer = async () => {
    const demande = validerCreation(draft);
    if (!demande.ok) { flash("err", demande.erreur); return; }
    setSaving(true);
    try {
      await appelerFonction("admin-sous-traitants", { action: "creer", ...draft });
      flash("ok", messageCreation(demande, fichesParId[demande.fournisseurId]?.nom));
      setDraft(VIDE); setShowForm(false);
      charger();
    } catch (e) {
      flash("err", "Erreur : " + e.message);
    }
    setSaving(false);
  };

  const basculer = async (l) => {
    const { data: { session } } = await supabase.auth.getSession();
    const payload = changementActif(!l.actif, { par: session?.user?.email || null, maintenant: new Date().toISOString() });
    setEnCours(l.id);
    const { error } = await supabase.from("sous_traitant_comptes").update(payload).eq("id", l.id);
    setEnCours(null);
    if (error) { flash("err", "Erreur : " + error.message); return; }
    flash("ok", l.actif
      ? `Accès de ${l.nom} désactivé : ses connexions en cours sont coupées.`
      : `Accès de ${l.nom} réactivé.`);
    charger();
  };

  const definirMdp = async () => {
    if (nouveauMdp.length < MOT_DE_PASSE_MIN) { flash("err", `Le mot de passe doit contenir au moins ${MOT_DE_PASSE_MIN} caractères.`); return; }
    setSaving(true);
    try {
      await appelerFonction("admin-users-local", { action: "set_password", email: mdpPour.email, password: nouveauMdp });
      flash("ok", `Nouveau mot de passe enregistré pour ${mdpPour.nom}.`);
      setMdpPour(null); setNouveauMdp("");
    } catch (e) {
      flash("err", "Erreur : " + e.message);
    }
    setSaving(false);
  };

  const label = { fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:T.textSub, display:"block", marginBottom:6 };
  const bouton = (plein) => ({
    display:"inline-flex", alignItems:"center", gap:6,
    background: plein ? acc.accent : "transparent", color: plein ? acc.onAccent : T.textSub,
    border: plein ? "none" : `1px solid ${T.border}`, borderRadius:RADIUS.md, padding:"8px 14px",
    fontFamily:"inherit", fontSize:FONT.sm.size, fontWeight:800, cursor:"pointer",
  });

  return (
    <div className="ac">
      <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", marginBottom:4, flexWrap:"wrap", gap:10 }}>
        <div>
          <div style={{ fontWeight:800, fontSize:FONT.md.size, marginBottom:4, color:T.text }}>Accès sous-traitants</div>
          <div style={{ color:T.textSub, fontSize:FONT.xs.size+1, lineHeight:1.6, maxWidth:620 }}>
            Un accès = une personne qui se connecte pour un sous-traitant. Elle ne verra que les chantiers confiés à ce sous-traitant, sans aucun prix.
            Les sous-traitants n'apparaissent pas dans la liste des utilisateurs. Désactiver un accès coupe la connexion immédiatement.
          </div>
        </div>
        <button onClick={() => { setShowForm(!showForm); setDraft(VIDE); }} style={bouton(!showForm)}>
          <Icon as={showForm ? X : Plus} size={13}/>
          {showForm ? "Annuler" : "Nouvel accès"}
        </button>
      </div>

      {succes && (
        <div style={{ display:"flex", alignItems:"center", gap:8, background:"rgba(34,197,94,0.12)", border:"1px solid rgba(34,197,94,0.3)", borderRadius:RADIUS.md, padding:"10px 14px", fontSize:FONT.sm.size, color:"#22c55e", margin:"12px 0", lineHeight:1.6 }}>
          <Icon as={Check} size={13}/><span>{succes}</span>
        </div>
      )}
      {erreur && (
        <div style={{ display:"flex", alignItems:"center", gap:8, background:"rgba(224,92,92,0.12)", border:"1px solid rgba(224,92,92,0.3)", borderRadius:RADIUS.md, padding:"10px 14px", fontSize:FONT.sm.size, color:"#e15a5a", margin:"12px 0" }}>
          <Icon as={AlertTriangle} size={13}/>{erreur}
        </div>
      )}

      {showForm && (
        <div style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:12, padding:"20px 18px", margin:"16px 0" }}>
          <div style={{ fontWeight:700, fontSize:14, marginBottom:16, color:T.text }}>Nouvel accès sous-traitant</div>
          {fichesSousTraitants.length === 0 ? (
            <div style={{ color:T.textSub, fontSize:FONT.sm.size, lineHeight:1.6 }}>
              Aucune fiche fournisseur n'est marquée « Sous-traitant ». Cochez d'abord la case « Sous-traitant » sur la fiche (Réglages &gt; Logistique &gt; Fournisseurs).
            </div>
          ) : (<>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:12, marginBottom:12 }}>
              <div>
                <label style={label}>Sous-traitant *</label>
                <select className="ti" value={draft.fournisseur_id} onChange={e=>setDraft(p=>({...p, fournisseur_id:e.target.value}))} style={{ width:"100%" }}>
                  <option value="">— Choisir la fiche —</option>
                  {fichesSousTraitants.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
                </select>
              </div>
              <div>
                <label style={label}>Nom de la personne *</label>
                <input className="ti" value={draft.nom} maxLength={120} onChange={e=>setDraft(p=>({...p, nom:e.target.value}))} placeholder="Prénom Nom" style={{ width:"100%" }}/>
              </div>
            </div>

            <label style={label}>Mode de connexion *</label>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:12 }}>
              {MODES_CONNEXION.map(m => (
                <label key={m} style={{ display:"inline-flex", alignItems:"center", gap:6, fontSize:FONT.sm.size, color:T.text, cursor:"pointer",
                  padding:"6px 10px", border:`1px solid ${draft.mode===m ? acc.accent : T.border}`, borderRadius:RADIUS.md }}>
                  <input type="radio" name="mode-st" checked={draft.mode===m} onChange={()=>setDraft(p=>({...p, mode:m}))}/>
                  {LIBELLES_MODE_CONNEXION[m]}
                </label>
              ))}
            </div>

            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:12, marginBottom:8 }}>
              {draft.mode === "identifiant" ? (
                <div>
                  <label style={label}>Identifiant *</label>
                  <input className="ti" value={draft.identifiant} onChange={e=>setDraft(p=>({...p, identifiant:e.target.value.toLowerCase()}))} placeholder="ex : dupont.peinture" style={{ width:"100%" }}/>
                </div>
              ) : (
                <div>
                  <label style={label}>Adresse e-mail *</label>
                  <input className="ti" type="email" value={draft.email} onChange={e=>setDraft(p=>({...p, email:e.target.value}))} placeholder="contact@sous-traitant.fr" style={{ width:"100%" }}/>
                </div>
              )}
              {draft.mode !== "lien_email" && (
                <div>
                  <label style={label}>Mot de passe * ({MOT_DE_PASSE_MIN} caractères min.)</label>
                  <input className="ti" type="text" autoComplete="new-password" value={draft.password} onChange={e=>setDraft(p=>({...p, password:e.target.value}))} style={{ width:"100%" }}/>
                </div>
              )}
            </div>
            <div style={{ color:T.textMuted, fontSize:FONT.xs.size+1, lineHeight:1.6, marginBottom:14 }}>
              {draft.mode === "email_mdp" && "La personne se connecte avec cette adresse et ce mot de passe. Aucun e-mail n'est envoyé : transmettez-lui le mot de passe."}
              {draft.mode === "lien_email" && "Un e-mail part à cette adresse (le même que pour un collaborateur) : la personne clique sur le lien et choisit son mot de passe."}
              {draft.mode === "identifiant" && "Pour une personne sans e-mail : elle se connecte avec cet identifiant et ce mot de passe."}
              {" "}Une adresse déjà utilisée par un collaborateur, un client Invest ou un autre compte est refusée.
            </div>
            <button onClick={creer} disabled={saving} style={{ ...bouton(true), cursor: saving ? "not-allowed" : "pointer" }}>
              <Icon as={Plus} size={13}/>{saving ? "Création…" : "Créer l'accès"}
            </button>
          </>)}
        </div>
      )}

      {erreurConnexions && (
        <div style={{ color:T.textMuted, fontSize:FONT.xs.size+1, margin:"12px 0" }}>
          Adresses et modes de connexion non disponibles pour le moment ({erreurConnexions}).
        </div>
      )}

      {loading ? (
        <div style={{ color:T.textMuted, fontSize:FONT.sm.size, marginTop:16 }}>Chargement…</div>
      ) : lignes.length === 0 ? (
        <div style={{ color:T.textMuted, fontSize:FONT.sm.size, marginTop:16 }}>Aucun accès sous-traitant pour l'instant.</div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:8, marginTop:16 }}>
          {lignes.map(l => (
            <div key={l.id} style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap", background:T.card, border:`1px solid ${T.border}`, borderRadius:RADIUS.lg, padding:"12px 14px", opacity: l.actif ? 1 : 0.6 }}>
              <Icon as={HardHat} size={16} color={T.textSub}/>
              <div style={{ flex:"1 1 240px", minWidth:0 }}>
                <div style={{ fontWeight:800, color:T.text, fontSize:FONT.sm.size }}>{l.nom}</div>
                <div style={{ color:T.textSub, fontSize:FONT.xs.size+1 }}>
                  {l.ficheNom}{!l.ficheSousTraitant && " — fiche plus marquée sous-traitant : accès bloqué"}
                </div>
              </div>
              <div style={{ flex:"1 1 220px", color:T.textSub, fontSize:FONT.xs.size+1, lineHeight:1.5 }}>
                <div>{l.modeLibelle}</div>
                {l.connexion && <div style={{ color:T.text }}>{l.connexion}</div>}
                {l.lienEnAttente && <div style={{ color:T.textMuted }}>Lien pas encore utilisé</div>}
              </div>
              <span style={{ fontSize:FONT.xs.size, fontWeight:800, padding:"3px 10px", borderRadius:RADIUS.pill,
                background: l.actif ? "rgba(34,197,94,0.12)" : "rgba(224,92,92,0.12)", color: l.actif ? "#22c55e" : "#e15a5a" }}>
                {l.actif ? "Actif" : "Désactivé"}
              </span>
              {l.actif && motDePasseRedefinissable(l) && l.email && (
                <button onClick={() => { setMdpPour(l); setNouveauMdp(""); }} title="Définir un nouveau mot de passe" style={bouton(false)}>
                  <Icon as={KeyRound} size={12}/>Mot de passe
                </button>
              )}
              <button onClick={() => basculer(l)} disabled={enCours === l.id} style={bouton(false)}>
                {enCours === l.id ? "…" : l.actif ? "Désactiver" : "Réactiver"}
              </button>
              {mdpPour?.id === l.id && (
                <div style={{ flexBasis:"100%", display:"flex", gap:8, alignItems:"center", flexWrap:"wrap", marginTop:4 }}>
                  <input className="ti" type="text" autoComplete="new-password" value={nouveauMdp} onChange={e=>setNouveauMdp(e.target.value)}
                    placeholder={`Nouveau mot de passe (${MOT_DE_PASSE_MIN} caractères min.)`} style={{ flex:"1 1 220px" }}/>
                  <button onClick={definirMdp} disabled={saving} style={bouton(true)}>Enregistrer</button>
                  <button onClick={() => setMdpPour(null)} style={bouton(false)}>Annuler</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
