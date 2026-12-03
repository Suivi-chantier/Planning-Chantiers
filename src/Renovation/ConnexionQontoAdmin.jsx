// src/Renovation/ConnexionQontoAdmin.jsx — bloc « Connexion Qonto » de
// Réglages › Maintenance (administrateurs seulement : rendu sous isAdmin dans
// Admin.jsx, et la fonction serveur refuse tout autre rôle).
// Projet « Banque connectée et toutes les factures », tâche 1.
//
//  - L'administrateur colle l'identifiant et la clé secrète de l'API Qonto.
//    Ils partent vers la fonction serveur qonto-connexion, qui les range dans
//    une table fermée au navigateur. L'écran ne relit jamais la clé : il ne
//    reçoit que ses 4 derniers caractères et la date d'enregistrement.
//  - « Tester la connexion » liste les comptes vus par Qonto (y compris le
//    compte externe Crédit Agricole) et compte les mouvements des 30 derniers
//    jours. Rien n'est enregistré.
//  - Une impossibilité reste visible : état illisible ≠ « non connecté » ;
//    compte illisible ≠ « 0 mouvement ».

import React, { useCallback, useEffect, useState } from "react";
import { Landmark, RefreshCw, AlertTriangle } from "lucide-react";
import { Icon } from "../ui";
import { RADIUS, FONT } from "../constants";
import { appelerFonction } from "./ProfilNotifications";
import { cleMasquee, texteMouvements } from "../../supabase/functions/qonto-connexion/qontoConnexion.js";

const FONCTION = "qonto-connexion";
const FORMAT_DATE = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const FORMAT_JOUR = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" });
const dateLisible = (iso, f = FORMAT_DATE) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? f.format(d) : "date inconnue";
};
const montant = (v, devise) => {
  if (typeof v !== "number") return "non fourni";
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: devise || "EUR" }).format(v);
  } catch {
    return `${v.toLocaleString("fr-FR")} ${devise || ""}`.trim();
  }
};

export default function ConnexionQontoAdmin({ T, acc }) {
  const [etat, setEtat] = useState({ chargement: true });
  const [login, setLogin] = useState("");
  const [cle, setCle] = useState("");
  const [enregistrement, setEnregistrement] = useState({ enCours: false, message: null, erreur: null });
  const [test, setTest] = useState({ enCours: false, resultat: null });

  const chargerEtat = useCallback(async () => {
    setEtat({ chargement: true });
    try {
      const rep = await appelerFonction(FONCTION, { body: { action: "etat" } });
      if (!rep || typeof rep.connecte !== "boolean") throw new Error("Réponse illisible du serveur.");
      setEtat(rep);
    } catch (e) {
      setEtat({ erreur: e.message || "Lecture impossible." });
    }
  }, []);

  useEffect(() => { chargerEtat(); }, [chargerEtat]);

  const enregistrer = async () => {
    setEnregistrement({ enCours: true, message: null, erreur: null });
    try {
      const rep = await appelerFonction(FONCTION, { body: { action: "enregistrer", login, cle } });
      if (!rep || rep.connecte !== true) throw new Error("Réponse illisible du serveur.");
      setEtat(rep);
      setCle("");
      setTest({ enCours: false, resultat: null });
      setEnregistrement({ enCours: false, message: "Clé enregistrée. Vous pouvez tester la connexion.", erreur: null });
    } catch (e) {
      setEnregistrement({ enCours: false, message: null, erreur: e.message || "Enregistrement impossible." });
    }
  };

  const tester = async () => {
    setTest({ enCours: true, resultat: null });
    try {
      const rep = await appelerFonction(FONCTION, { body: { action: "tester" } });
      setTest({ enCours: false, resultat: rep || { ok: false, error: "Réponse vide du serveur." } });
    } catch (e) {
      setTest({ enCours: false, resultat: { ok: false, error: e.message || "Test impossible." } });
    }
  };

  const champ = {
    width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: RADIUS.md,
    border: `1px solid ${T.fieldBorder || T.border}`, background: T.inputBg || T.fieldBg || T.card,
    color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size,
  };
  const bouton = (actif) => ({
    display: "inline-flex", alignItems: "center", gap: 5, padding: "8px 14px", borderRadius: RADIUS.md, border: "none",
    background: actif ? acc.accent : T.border, color: actif ? acc.onAccent : T.textMuted,
    fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 800, cursor: actif ? "pointer" : "not-allowed",
  });
  const petit = { fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.6 };
  const rouge = "#e15a5a";
  const orange = "#f59e0b";
  const vert = "#22c55e";

  const peutEnregistrer = !enregistrement.enCours && login.trim() && cle.trim();
  const connecte = etat.connecte === true;
  const r = test.resultat;

  return (
    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, padding: 14, marginTop: 14 }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textMuted, marginBottom: 10 }}>
        <Icon as={Landmark} size={11}/>
        Connexion Qonto
      </div>

      <div style={{ padding: "10px 12px", background: T.card, borderRadius: RADIUS.md }}>
        {/* ── État ── */}
        <div style={{ fontSize: FONT.sm.size, color: T.text, marginBottom: 8 }}>
          {etat.chargement && <span style={{ color: T.textMuted }}>Lecture de l'état de la connexion…</span>}
          {etat.erreur && (
            <span style={{ color: orange }}>
              <Icon as={AlertTriangle} size={12}/> État de la connexion inconnu : {etat.erreur}{" "}
              <button type="button" className="btn-g" onClick={chargerEtat} style={{ marginLeft: 6 }}>Réessayer</button>
            </span>
          )}
          {!etat.chargement && !etat.erreur && (connecte ? (
            <>
              <div><strong style={{ color: vert }}>Connecté</strong> — identifiant <strong>{etat.login}</strong>, clé <strong>{cleMasquee(etat.cle_fin)}</strong></div>
              <div style={petit}>
                Enregistrée le {dateLisible(etat.enregistre_le)}{etat.enregistre_par ? ` par ${etat.enregistre_par}` : ""}.
                La clé n'est jamais réaffichée : seuls ses 4 derniers caractères le sont.
              </div>
            </>
          ) : (
            <div><strong style={{ color: T.textSub }}>Non connecté</strong> — aucune clé Qonto enregistrée.</div>
          ))}
        </div>

        {/* ── Où trouver la clé ── */}
        <div style={{ ...petit, marginBottom: 10 }}>
          Dans Qonto : <strong>Paramètres → Intégrations et partenaires → API</strong>. Copiez l'identifiant
          (de la forme « nom-organisation-1234 ») et la clé secrète, puis collez-les ci-dessous.
          L'application s'en sert uniquement pour <strong>lire</strong> les comptes et les mouvements :
          elle ne lance ni paiement ni virement. {connecte ? "Coller une nouvelle clé remplace l'ancienne." : ""}
        </div>

        {/* ── Saisie ── */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ flex: "1 1 200px", fontSize: FONT.xs.size + 1, color: T.textSub }}>
            Identifiant
            <input type="text" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="nom-organisation-1234"
              autoComplete="off" spellCheck={false} style={{ ...champ, marginTop: 4 }}/>
          </label>
          <label style={{ flex: "1 1 240px", fontSize: FONT.xs.size + 1, color: T.textSub }}>
            Clé secrète
            <input type="password" value={cle} onChange={(e) => setCle(e.target.value)} placeholder="Collez la clé ici"
              autoComplete="new-password" spellCheck={false} style={{ ...champ, marginTop: 4 }}/>
          </label>
          <button type="button" onClick={enregistrer} disabled={!peutEnregistrer} style={bouton(!!peutEnregistrer)}>
            {enregistrement.enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
        {enregistrement.message && <div style={{ ...petit, color: vert, marginTop: 6, fontWeight: 600 }}>{enregistrement.message}</div>}
        {enregistrement.erreur && <div style={{ ...petit, color: rouge, marginTop: 6, fontWeight: 600 }}>{enregistrement.erreur}</div>}

        {/* ── Test ── */}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
          <div style={{ flex: 1, minWidth: 200, ...petit }}>
            Liste les comptes que Qonto voit (dont le compte Crédit Agricole relié) et compte les mouvements
            des 30 derniers jours. Rien n'est enregistré.
          </div>
          <button type="button" onClick={tester} disabled={!connecte || test.enCours} style={bouton(connecte && !test.enCours)}>
            <Icon as={RefreshCw} size={11} style={test.enCours ? { animation: "spin 1s linear infinite" } : undefined}/>
            {test.enCours ? "Test en cours…" : "Tester la connexion"}
          </button>
        </div>

        {r && !r.ok && (
          <div role="alert" style={{ ...petit, color: rouge, marginTop: 10, fontWeight: 600 }}>
            ⚠ Échec de la connexion : {r.error || "erreur inconnue."}
            {r.qonto_status != null ? <span style={{ color: T.textSub, fontWeight: 400 }}> (code Qonto {r.qonto_status})</span> : null}
          </div>
        )}

        {r && r.ok && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: FONT.sm.size, color: T.text, marginBottom: 4 }}>
              <strong style={{ color: vert }}>✓ Qonto répond</strong>
              {r.organisation ? <> — {r.organisation}</> : null}
            </div>
            <div style={{ ...petit, marginBottom: 8 }}>
              Période lue : du {dateLisible(r.fenetre?.du, FORMAT_JOUR)} au {dateLisible(r.fenetre?.au, FORMAT_JOUR)} (mouvements passés en banque).
              {r.resume?.texte ? <> · {r.resume.texte}</> : null}
            </div>
            {Array.isArray(r.comptes) && r.comptes.length === 0 && (
              <div style={{ ...petit, color: orange, fontWeight: 600 }}>Qonto n'a renvoyé aucun compte.</div>
            )}
            {Array.isArray(r.comptes) && r.comptes.length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.xs.size + 1, color: T.text, minWidth: 560 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: T.textMuted }}>
                      <th style={{ padding: "4px 6px" }}>Compte</th>
                      <th style={{ padding: "4px 6px" }}>Banque</th>
                      <th style={{ padding: "4px 6px" }}>IBAN</th>
                      <th style={{ padding: "4px 6px", textAlign: "right" }}>Solde</th>
                      <th style={{ padding: "4px 6px" }}>Mouvements (30 jours)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.comptes.map((c, i) => (
                      <tr key={i} style={{ borderTop: `1px solid ${T.border}` }}>
                        <td style={{ padding: "6px", fontWeight: 600 }}>{c.nom}</td>
                        <td style={{ padding: "6px" }}>{c.banque}</td>
                        <td style={{ padding: "6px", fontFamily: "monospace" }}>{c.iban_masque || "—"}</td>
                        <td style={{ padding: "6px", textAlign: "right", color: typeof c.solde === "number" ? T.text : T.textMuted }}>{montant(c.solde, c.devise)}</td>
                        <td style={{ padding: "6px", fontWeight: 600, color: !c.lisible ? rouge : c.a_verifier || c.tronque ? orange : T.text }}>
                          {texteMouvements(c)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
