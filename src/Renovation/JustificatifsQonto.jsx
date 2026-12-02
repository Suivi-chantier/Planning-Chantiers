import React, { useEffect, useState } from "react";
import { FONT, RADIUS, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { Paperclip, ExternalLink, Loader2, RefreshCw, AlertTriangle, ChevronUp } from "lucide-react";
import { appelerFonction } from "./ProfilNotifications";
import {
  lienExpire, tailleLisible, typeLisible, nbPiecesQonto, PIECES_MAX,
} from "../../supabase/functions/qonto-justificatif/qontoJustificatif.js";

// « Voir le justificatif (Qonto) » — page Banque (projet banque-et-factures,
// tâche 10). Affichage À LA DEMANDE des pièces déjà déposées dans Qonto pour
// un mouvement : la fonction serveur qonto-justificatif (admins actifs
// seulement) demande à Qonto une adresse de téléchargement temporaire pour
// chaque pièce enregistrée sur ce mouvement. Rien n'est enregistré.
// Une adresse dont le délai est passé n'est plus proposée : « lien expiré,
// recharger » (règle : qontoJustificatif.mjs, lienExpire).

const VERIF_EXPIRATION_MS = 20_000;

export default function JustificatifsQonto({ T, mouvement, petitBouton }) {
  const nb = nbPiecesQonto(mouvement);
  const [etat, setEtat] = useState({ ouvert: false, enCours: false, erreur: null, pieces: null, tronque: false });
  const [maintenant, setMaintenant] = useState(() => new Date().toISOString());

  // Horloge de l'écran : seulement quand des liens sont affichés.
  useEffect(() => {
    if (!etat.ouvert || !etat.pieces) return undefined;
    const t = setInterval(() => setMaintenant(new Date().toISOString()), VERIF_EXPIRATION_MS);
    return () => clearInterval(t);
  }, [etat.ouvert, etat.pieces]);

  if (!nb) return null;

  const charger = async () => {
    setEtat((e) => ({ ...e, ouvert: true, enCours: true, erreur: null }));
    try {
      const rep = await appelerFonction("qonto-justificatif", { body: { mouvement_id: mouvement.id } });
      const pieces = Array.isArray(rep?.pieces) ? rep.pieces : [];
      if (!pieces.length) throw new Error(rep?.error || "Qonto n'a renvoyé aucune pièce.");
      setMaintenant(new Date().toISOString());
      setEtat({ ouvert: true, enCours: false, erreur: null, pieces, tronque: rep?.tronque === true });
    } catch (e) {
      setEtat({ ouvert: true, enCours: false, erreur: e?.message || "erreur inconnue", pieces: null, tronque: false });
    }
  };

  const libelle = nb > 1 ? `Voir les ${nb} justificatifs (Qonto)` : "Voir le justificatif (Qonto)";
  if (!etat.ouvert) {
    return (
      <button data-banque-voir-justificatif-qonto onClick={charger} style={petitBouton(SEMANTIC.success)}>
        <Icon as={Paperclip} size={12} /> {libelle}
      </button>
    );
  }

  const danger = SEMANTIC.danger, warning = SEMANTIC.warning;
  return (
    <div data-banque-justificatifs-qonto style={{ display: "flex", flexDirection: "column", gap: 6, padding: "8px 10px", border: `1px solid ${T.border}`, borderRadius: RADIUS.md, background: T.surface, width: "100%", maxWidth: 320, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Icon as={Paperclip} size={12} color={T.textSub} />
        <span style={{ flex: 1, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: T.textSub }}>Dans Qonto</span>
        <button onClick={() => setEtat((e) => ({ ...e, ouvert: false }))} aria-label="Replier" style={{ background: "transparent", border: "none", color: T.textSub, cursor: "pointer", padding: 0, display: "flex" }}>
          <Icon as={ChevronUp} size={14} />
        </button>
      </div>

      {etat.enCours && <span style={{ fontSize: FONT.xs.size, color: T.textSub }}><Icon as={Loader2} size={12} className="spin" /> Demande à Qonto…</span>}

      {!etat.enCours && etat.erreur && (
        <div role="alert" data-banque-justificatif-erreur style={{ fontSize: FONT.xs.size, color: danger.color, lineHeight: 1.35 }}>
          <Icon as={AlertTriangle} size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
          Justificatif non affiché : {etat.erreur}
          <div style={{ marginTop: 6 }}>
            <button onClick={charger} style={petitBouton(null)}><Icon as={RefreshCw} size={12} /> Réessayer</button>
          </div>
        </div>
      )}

      {!etat.enCours && etat.pieces && etat.pieces.map((p) => {
        const details = [typeLisible(p.type), tailleLisible(p.taille)].filter(Boolean).join(" · ");
        if (!p.ok) {
          return (
            <div key={p.id} data-banque-justificatif-piece data-ok="non" style={{ fontSize: FONT.xs.size, color: danger.color, lineHeight: 1.35 }}>
              {p.nom ? <strong>{p.nom} : </strong> : null}{p.erreur}
            </div>
          );
        }
        const expire = lienExpire(p, maintenant);
        return (
          <div key={p.id} data-banque-justificatif-piece data-ok="oui" data-expire={expire ? "oui" : "non"} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: T.text, overflowWrap: "anywhere" }}>{p.nom}</div>
            {details && <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{details}</div>}
            {expire ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: FONT.xs.size, color: warning.color }}>Lien expiré</span>
                <button data-banque-justificatif-recharger onClick={charger} style={petitBouton(null)}><Icon as={RefreshCw} size={12} /> Recharger</button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <a data-banque-justificatif-ouvrir href={p.url} target="_blank" rel="noopener noreferrer" style={{ ...petitBouton(SEMANTIC.info), textDecoration: "none" }}>
                  <Icon as={ExternalLink} size={12} /> Ouvrir
                </a>
                {p.probante && (
                  <a href={p.probante.url} target="_blank" rel="noopener noreferrer" style={{ ...petitBouton(null), textDecoration: "none" }}>
                    <Icon as={ExternalLink} size={12} /> Version probante
                  </a>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!etat.enCours && etat.tronque && <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>Seules les {PIECES_MAX} premières pièces sont affichées : les autres restent dans Qonto.</div>}
      {!etat.enCours && etat.pieces && <div style={{ fontSize: FONT.xs.size, color: T.textMuted, lineHeight: 1.35 }}>Lien temporaire fourni par Qonto, rien n'est copié dans l'application.</div>}
    </div>
  );
}
