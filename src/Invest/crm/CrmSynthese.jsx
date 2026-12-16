// src/Invest/crm/CrmSynthese.jsx — Vue « Synthèse » du CRM : une ligne par client.
//
// Présentation seule (tâche 8 du projet refonte-invest-audit) : les tuiles, la barre d'outils et le filtrage
// vivent dans CrmV2 ; ici, le tableau. En-tête bleu nuit, lignes teintées en alternance, trait de couleur à
// gauche (rouge = retard ou blocage, orange = attention). La « Prochaine action » passe à la ligne (jamais
// coupée). Objectif, Secteur et Dernier échange sont masqués par défaut et s'affichent depuis « Filtres ».
// Lecture seule : un clic ouvre la fiche client. Calculs : avancementVue.mjs.
import React from "react";
import { ETAPES_PARCOURS } from "../dossiers/parcours";
import { attentionRequise } from "./avancementVue";
import { echeanceCourte } from "./crmV2Vue";
import { colonnesSynthese } from "./crmPresentation.mjs";
import { LIBELLE_SANS_MISSION } from "./avancementClient";
import CrmContactRapide from "./CrmContactRapide";
import { Vide, dateFr, eur, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const VIOLET = "#7c3aed";
const TON = { rouge: ROUGE, orange: ORANGE, violet: VIOLET, neutre: GRIS, vert: VERT, bleu: BLEU, gris: GRIS };

export const bornesBudget = (tranche) => {
  if (!tranche) return { budgetMin: null, budgetMax: null };
  const [a, b] = tranche.split("-");
  return { budgetMin: a ? Number(a) * 1000 : null, budgetMax: b ? Number(b) * 1000 : null };
};

function Echeance({ T, iso, aujourdhui }) {
  if (!iso) return <span style={{ color: T.textMuted }}>sans date</span>;
  const e = echeanceCourte(iso, aujourdhui);
  return <span style={{ color: e.ton === "neutre" ? T.textSub : TON[e.ton], fontWeight: 800 }}>{e.texte}</span>;
}

const tiret = (T) => <span style={{ color: T.textMuted }}>—</span>;

export default function CrmSynthese({ T, lignes, erreur, aujourdhui, colonnes, onClient, telephone = false, onNoter = null }) {
  if (erreur) return <Vide T={T} titre="Clients illisibles" texte={erreur} />;
  const { cles, titres, grille } = colonnesSynthese(colonnes);
  const cellule = {
    client: (l, motifs) => (
      <div className="crm-cel" title={motifs.map((m) => m.libelle).join(" · ")}>
        <b style={{ color: T.text, fontSize: 13.5 }}>{l.nom}</b>
        <div style={{ fontSize: 11, color: T.textMuted }}>
          {l.nbProjetsEnCours + l.nbProjetsTermines === 0 ? "Aucun projet"
            : [l.nbProjetsEnCours ? `${l.nbProjetsEnCours} en cours` : null, l.nbProjetsTermines ? `${l.nbProjetsTermines} terminé${l.nbProjetsTermines > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}
          {l.signaux.pretNouvelInvestissement && <span style={{ color: VERT, fontWeight: 800 }}> · prêt pour un nouvel investissement</span>}
        </div>
      </div>
    ),
    conseiller: (l) => <div className="crm-cel" style={{ color: T.textSub }}>{l.conseiller || tiret(T)}</div>,
    budget: (l) => <div className="crm-cel" style={{ color: T.text, fontWeight: 700 }}>{l.budget ? eur(l.budget) : tiret(T)}</div>,
    objectif: (l) => <div className="crm-cel" style={{ color: T.textSub }} title={l.objectif || ""}>{l.objectif || tiret(T)}</div>,
    secteur: (l) => <div className="crm-cel" style={{ color: T.textSub }} title={l.secteur || ""}>{l.secteur || tiret(T)}</div>,
    statut: (l) => (
      <div className="crm-cel">
        <div style={{ color: T.text, fontWeight: 700, fontSize: 12.5 }}>{l.statutClient}</div>
        <div style={{ fontSize: 11, color: T.textMuted }}>{l.statutRecherche}</div>
      </div>
    ),
    etape: (l) => (
      <div className="crm-cel" style={{ color: T.textSub }}>
        {l.etapeActuelle ? <><b style={{ color: l.etapeActuelle.statut === "bloquee" ? ROUGE : T.text }}>{l.etapeActuelle.libelle}</b> <span style={{ color: T.textMuted }}>{l.etapeActuelle.numero}/{ETAPES_PARCOURS.length}</span></>
          : l.nbProjetsEnCours === 0 ? <span data-sans-mission="oui" style={{ color: T.textMuted }}>{l.nbProjetsTermines ? "Aucune mission en cours" : LIBELLE_SANS_MISSION}</span> : tiret(T)}
        {l.nbProjetsEnCours > 1 && <div style={{ fontSize: 11, color: T.textMuted }}>+ {l.nbProjetsEnCours - 1} autre{l.nbProjetsEnCours > 2 ? "s" : ""} projet{l.nbProjetsEnCours > 2 ? "s" : ""}</div>}
      </div>
    ),
    echange: (l) => (
      <div className="crm-cel" style={{ color: l.signaux.inactif ? ORANGE : T.textSub, fontWeight: l.signaux.inactif ? 800 : 500 }} title={l.signaux.inactif ? "Sans activité récente" : ""}>
        {l.dernierEchange ? dateFr(l.dernierEchange).slice(0, 5) : <span style={{ color: T.textMuted }}>aucun</span>}
      </div>
    ),
    commentaire: (l) => (
      <div className="crm-cel" style={{ color: T.textSub }} title={l.dernierCommentaire ? `${dateFr(l.dernierCommentaire.quand)} · ${l.dernierCommentaire.source}${l.dernierCommentaire.auteur ? ` · ${l.dernierCommentaire.auteur}` : ""} : ${l.dernierCommentaire.texte}` : ""}>
        {l.dernierCommentaire ? <>{l.dernierCommentaire.quand && <span style={{ color: T.textMuted }}>{dateFr(l.dernierCommentaire.quand).slice(0, 5)} · </span>}{l.dernierCommentaire.texte}</> : tiret(T)}
      </div>
    ),
    // Prochaine action : jamais coupée (retour à la ligne), l'échéance en dessous.
    action: (l) => (
      <div data-prochaine-action="entiere" style={{ minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.35 }}>
        {l.actionIndisponible ? <span style={{ color: ORANGE }}>Avancement indisponible</span>
          : l.prochaineAction ? <><span style={{ color: T.text, fontWeight: 700 }}>{l.prochaineAction}</span> · <Echeance T={T} iso={l.echeance} aujourdhui={aujourdhui} /></>
          : l.signaux.sansAction ? <span style={{ color: ORANGE, fontWeight: 800 }}>Aucune action prévue</span> : tiret(T)}
      </div>
    ),
  };
  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, overflow: "hidden" }}>
      <div className="crm-ent crm-ent-bleu" style={{ gridTemplateColumns: grille }}>
        {titres.map((t) => <span key={t}>{t}</span>)}
      </div>
      {lignes.length === 0 ? <div style={{ padding: 12 }}><Vide T={T} titre="Aucun client" texte="Aucun client ne correspond aux filtres." /></div> : lignes.map((l, i) => {
        const motifs = attentionRequise(l.signaux);
        const couleur = motifs.some((m) => m.ton === "rouge") ? ROUGE : motifs.length ? ORANGE : "transparent";
        return (
          <div key={l.id} className={`crm-lig crm-clic${i % 2 === 1 ? " crm-lig-alt" : ""}`} data-ligne-teintee={i % 2 === 1 ? "oui" : undefined} role="button" tabIndex={0}
            style={{ gridTemplateColumns: grille, borderLeft: `4px solid ${couleur}`, alignItems: "start" }}
            onClick={() => onClient(l.id)} onKeyDown={(e) => { if (e.key === "Enter") onClient(l.id); }}>
            {cles.map((cle) => <React.Fragment key={cle}>{cellule[cle](l, motifs)}</React.Fragment>)}
            {/* Téléphone : Appeler / SMS / E-mail en une touche, sans ouvrir la fiche (invest-mobile, 4b). */}
            {telephone && <CrmContactRapide T={T} client={l} onNoter={onNoter} />}
          </div>
        );
      })}
    </div>
  );
}
