// src/Invest/crm/AccesPortail.jsx — « Accès au portail client » (fiche Client V2).
//
// Réservé aux administrateurs et aux commerciaux (même règle que la base et la fonction
// portail-inviter-client : l'écran ne fait que masquer ce qui serait refusé). Invite le
// client à son espace /espace-client, renvoie le lien, ou révoque l'accès. Rien n'est
// envoyé sans confirmation.
// « Voir l'e-mail d'invitation » (tâche 5a, lancement du portail) : aperçu en LECTURE SEULE,
// construit par le même module que le vrai e-mail (invitation.mjs) ; il ne crée aucun compte,
// aucun lien, n'enregistre rien et n'envoie rien.
// « Mot d'accueil du conseiller » (tâche 5c) : texte proposé (motAccueil.mjs, même module que la fonction
// Edge), modifiable, avec l'aperçu tel que le client le verra (même carte « Messages » que l'espace client,
// en lecture seule). Lectures seules ici ; le texte part AVEC l'invitation, et c'est la fonction
// portail-inviter-client qui l'enregistre comme premier message, une seule fois (fil encore vide).
import React, { useCallback, useEffect, useState } from "react";
import { supabase, invoquerFonction } from "../../supabase";
import { Section, Discret, Pastille, dateFr, VERT, ORANGE, GRIS, ROUGE } from "./ui";
import { apercuCourrielInvitation, choisirConseillerDossier } from "./invitationEmail";
import { peutLireCarteConseiller } from "../opportunites/supports/carteConseiller.js";
import { etatMotAccueil, motAccueilParDefaut, problemeMotAccueil, nettoyerMotAccueil, longueurMotAccueil, resultatMotAccueil, MOT_ACCUEIL_MAX, TEXTES_MOT_ACCUEIL as TA } from "./motAccueil";
import CarteMessages from "../../Portail/MessagesEcran";
import { CSS_ESPACE } from "../../Portail/PortailEcran";

export const ROLES_GESTIONNAIRES = ["admin", "commercial"];

export default function AccesPortail({ T, client, profil }) {
  const [acces, setAcces] = useState(null); // null = chargement ; { erreur } ou { lignes }
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [apercu, setApercu] = useState(null); // null = fermé ; { chargement } ; résultat d'apercuCourrielInvitation
  const [accueil, setAccueil] = useState(null); // null = chargement ; résultat d'etatMotAccueil
  const [texteAccueil, setTexteAccueil] = useState("");
  const [avecAccueil, setAvecAccueil] = useState(true);
  const [noteAccueil, setNoteAccueil] = useState(null); // { ok, texte } après l'invitation
  const autorise = ROLES_GESTIONNAIRES.includes(profil?.role);

  const charger = useCallback(async () => {
    const r = await supabase.from("invest_portail_comptes").select("id,statut,invite_le,revoque_le").eq("client_id", client.id).order("invite_le", { ascending: false });
    setAcces(r.error ? { erreur: r.error.message } : { lignes: r.data || [] });
  }, [client.id]);
  useEffect(() => { if (autorise) charger(); }, [autorise, charger]);

  // Mot d'accueil : lectures seules (dossiers, conseiller, nombre de messages du fil), rien n'est écrit.
  const chargerAccueil = useCallback(async (garderTexte = false) => {
    try {
      const rd = await supabase.from("invest_dossiers").select("conseiller_id,statut,date_ouverture,created_at").eq("client_id", client.id);
      const id = rd.error ? null : choisirConseillerDossier(rd.data);
      let utilisateur = null, utilisateurLu = true;
      if (id) {
        const ru = await supabase.from("utilisateurs").select("nom,actif").eq("id", id).maybeSingle();
        if (ru.error) utilisateurLu = false; else utilisateur = ru.data;
      }
      const rm = await supabase.from("invest_portail_messages").select("id", { count: "exact", head: true }).eq("client_id", client.id);
      const e = etatMotAccueil({ dossiers: rd.error ? null : (rd.data || []), utilisateur, utilisateurLu, messagesExistants: rm.error ? null : rm.count });
      setAccueil(e);
      if (!garderTexte) setTexteAccueil(motAccueilParDefaut({ prenom: client.prenom, nom: client.nom, conseiller: e.conseiller }));
    } catch {
      setAccueil({ etat: "conseiller_illisible", conseiller: "" });
    }
  }, [client.id, client.prenom, client.nom]);
  useEffect(() => { if (autorise) chargerAccueil(); }, [autorise, chargerAccueil]);

  if (!autorise) return null;
  const email = String(client.email || "").trim();
  const actif = acces?.lignes?.find((l) => l.statut === "actif") || null;
  const revoque = !actif ? acces?.lignes?.find((l) => l.statut === "revoque") || null : null;
  const accueilPropose = accueil?.etat === "a_proposer" || accueil?.etat === "fil_illisible";
  const accueilEnvoye = accueilPropose && avecAccueil ? nettoyerMotAccueil(texteAccueil) : "";
  const problemeAccueil = accueilPropose && avecAccueil ? problemeMotAccueil(texteAccueil) : null;

  const inviter = async () => {
    const renvoi = !!actif;
    const question = renvoi
      ? `Renvoyer un lien d'accès à ${email} ?\n\nLe client recevra un nouvel e-mail pour choisir son mot de passe.`
      : `Inviter ${email} à son espace client Profero Invest ?\n\nLe client recevra un e-mail avec un lien pour choisir son mot de passe. Il ne verra que ce que vous avez choisi de lui montrer (dossier, tâches, documents).`;
    if (!window.confirm(accueilEnvoye ? `${question}\n\nVotre mot d'accueil sera le premier message de son espace (aucun e-mail de plus).` : question)) return;
    setOccupe(true); setErreur(""); setMessage(""); setNoteAccueil(null);
    try {
      const r = await invoquerFonction("portail-inviter-client", accueilEnvoye ? { clientId: client.id, motAccueil: accueilEnvoye } : { clientId: client.id });
      setMessage(r.renvoi ? `Nouveau lien envoyé à ${r.envoyeA}.` : `Invitation envoyée à ${r.envoyeA}.`);
      setNoteAccueil(resultatMotAccueil(r.motAccueil));
    } catch (e) { setErreur(e.message); }
    setOccupe(false);
    charger();
    chargerAccueil(true);
  };

  // Aperçu de l'e-mail : lectures seules (dossier, conseiller, carte), rien n'est écrit ni envoyé.
  const voirApercu = async () => {
    if (apercu) { setApercu(null); return; }
    setApercu({ chargement: true });
    try {
      const rd = await supabase.from("invest_dossiers").select("conseiller_id,statut,date_ouverture,created_at").eq("client_id", client.id);
      const id = rd.error ? null : choisirConseillerDossier(rd.data);
      let utilisateur = null, utilisateurLu = true, carte = null, carteLue = "ok";
      if (id) {
        const ru = await supabase.from("utilisateurs").select("nom,actif").eq("id", id).maybeSingle();
        if (ru.error) utilisateurLu = false; else utilisateur = ru.data;
        if (!peutLireCarteConseiller(profil?.role)) carteLue = "reservee";
        else {
          const rk = await supabase.from("invest_conseiller_cartes").select("telephone_pro,whatsapp,lien_rdv").eq("utilisateur_id", id).maybeSingle();
          if (rk.error) carteLue = "erreur"; else carte = rk.data;
        }
      }
      setApercu(apercuCourrielInvitation({ client, renvoi: !!actif, dossiers: rd.error ? null : (rd.data || []), utilisateur, utilisateurLu, carte, carteLue }));
    } catch (e) {
      setApercu({ courriel: null, notes: [], erreur: `Aperçu impossible pour le moment : ${e.message || "lecture refusée"}` });
    }
  };

  const revoquer = async () => {
    if (!window.confirm(`Révoquer l'accès au portail de ce client ?\n\nIl sera déconnecté tout de suite et ne pourra plus se connecter. Vous pourrez l'inviter de nouveau plus tard.`)) return;
    setOccupe(true); setErreur(""); setMessage("");
    const r = await supabase.from("invest_portail_comptes")
      .update({ statut: "revoque", revoque_le: new Date().toISOString(), revoque_par: profil?.email || null })
      .eq("client_id", client.id).eq("statut", "actif").select("id");
    if (r.error) setErreur(r.error.message);
    else if (!r.data?.length) setErreur("Révocation refusée : droits insuffisants.");
    else setMessage("Accès révoqué.");
    setOccupe(false);
    charger();
  };

  return (
    <Section T={T} compact titre="Accès au portail client">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          {acces === null && <Discret T={T}>Chargement…</Discret>}
          {acces?.erreur && <Discret T={T} style={{ color: ROUGE }}>Statut illisible : {acces.erreur}</Discret>}
          {acces?.lignes && (actif
            ? <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Pastille couleur={VERT}>Accès ouvert</Pastille><Discret T={T}>Invité le {dateFr(actif.invite_le)} · {email}</Discret></div>
            : revoque
              ? <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Pastille couleur={ORANGE}>Accès révoqué</Pastille><Discret T={T}>Révoqué le {dateFr(revoque.revoque_le)}</Discret></div>
              : <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Pastille couleur={GRIS}>Pas d'accès</Pastille><Discret T={T}>{email || "Aucune adresse e-mail sur la fiche : renseignez-la pour inviter le client."}</Discret></div>)}
        </div>
        {acces?.lignes && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={occupe || !email || !!problemeAccueil} onClick={inviter}>{actif ? "Renvoyer le lien" : revoque ? "Inviter de nouveau" : "Inviter au portail"}</button>
            {actif && <button className="inv-btn inv-btn-sm" disabled={occupe} onClick={revoquer}>Révoquer l'accès</button>}
            <button className="inv-btn inv-btn-sm" disabled={apercu?.chargement} onClick={voirApercu}>{apercu && !apercu.chargement ? "Masquer l'aperçu" : "Voir l'e-mail d'invitation"}</button>
          </div>
        )}
      </div>
      {acces?.lignes && email && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${GRIS}40` }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{TA.titre}</div>
          {accueil === null && <Discret T={T}>{TA.chargement}</Discret>}
          {accueil?.etat === "deja_echanges" && <Discret T={T}>{TA.dejaEchanges}</Discret>}
          {accueil?.etat === "sans_conseiller" && <Discret T={T} style={{ color: ORANGE }}>{TA.sansConseiller}</Discret>}
          {accueil?.etat === "conseiller_illisible" && <Discret T={T} style={{ color: ROUGE }}>{TA.conseillerIllisible}</Discret>}
          {accueilPropose && (
            <>
              <Discret T={T} style={{ marginBottom: 6 }}>{TA.intro}</Discret>
              {accueil.etat === "fil_illisible" && <Discret T={T} style={{ color: ORANGE, marginBottom: 6 }}>{TA.filIllisible}</Discret>}
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={avecAccueil} disabled={occupe} onChange={(x) => setAvecAccueil(x.target.checked)} /> {TA.case}
              </label>
              {avecAccueil && (
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
                  <div style={{ flex: "1 1 320px", minWidth: 0, maxWidth: 560 }}>
                    <label htmlFor="mot-accueil-texte" style={{ display: "block", fontSize: 12, marginBottom: 4 }}>{TA.libelle}</label>
                    <textarea id="mot-accueil-texte" className="inv-textarea" value={texteAccueil} maxLength={MOT_ACCUEIL_MAX} disabled={occupe} rows={12}
                      onChange={(x) => setTexteAccueil(x.target.value)}
                      style={{ width: "100%", boxSizing: "border-box", lineHeight: 1.45, resize: "vertical", ...(problemeAccueil ? { borderColor: ROUGE } : {}) }} />
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                      <Discret T={T}>{TA.aide} {longueurMotAccueil(nettoyerMotAccueil(texteAccueil))} / {MOT_ACCUEIL_MAX}</Discret>
                      <button type="button" className="inv-btn inv-btn-sm" disabled={occupe} onClick={() => setTexteAccueil(motAccueilParDefaut({ prenom: client.prenom, nom: client.nom, conseiller: accueil.conseiller }))}>{TA.retablir}</button>
                    </div>
                    {problemeAccueil && <Discret T={T} style={{ color: ROUGE, marginTop: 4 }}>{problemeAccueil}</Discret>}
                  </div>
                  <div style={{ flex: "1 1 300px", minWidth: 0, maxWidth: 460 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 6 }}>{TA.apercu}</div>
                    <div className="pc-racine" style={{ minHeight: 0, borderRadius: 16, padding: 12 }}>
                      <style>{CSS_ESPACE}</style>
                      <CarteMessages lectureSeule section={problemeAccueil ? { etat: "vide", lignes: [] } : { etat: "ok", lignes: [{ id: "mot-accueil-apercu", envoye_le: "", auteur: "profero", auteur_nom: accueil.conseiller, texte: accueilEnvoye, lu_client_le: null }] }} />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          {noteAccueil && <Discret T={T} style={{ marginTop: 6, color: noteAccueil.ok ? VERT : ORANGE }}>{noteAccueil.texte}</Discret>}
        </div>
      )}
      {apercu?.chargement && <Discret T={T} style={{ marginTop: 10 }}>Préparation de l'aperçu…</Discret>}
      {apercu && !apercu.chargement && (
        <div style={{ marginTop: 12 }}>
          {apercu.erreur && <Discret T={T} style={{ color: ROUGE, marginBottom: 6 }}>{apercu.erreur}</Discret>}
          {(apercu.notes || []).map((n) => <Discret key={n} T={T} style={{ marginBottom: 4 }}>{n}</Discret>)}
          {apercu.courriel && (
            <>
              <div style={{ fontSize: 13, margin: "8px 0 6px" }}><strong>Objet :</strong> {apercu.courriel.sujet}</div>
              <iframe title="Aperçu de l'e-mail d'invitation" sandbox="" srcDoc={apercu.courriel.html}
                style={{ width: "100%", maxWidth: 640, height: 980, border: `1px solid ${GRIS}`, borderRadius: 8, background: "#071426", display: "block" }} />
              <details style={{ marginTop: 8 }}>
                <summary style={{ cursor: "pointer", fontSize: 13 }}>Version texte (messageries sans mise en forme)</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: "6px 0 0" }}>{apercu.courriel.texte}</pre>
              </details>
            </>
          )}
        </div>
      )}
      {message && <Discret T={T} style={{ marginTop: 8, color: VERT }}>{message}</Discret>}
      {erreur && <Discret T={T} style={{ marginTop: 8, color: ROUGE }}>{erreur}</Discret>}
    </Section>
  );
}
