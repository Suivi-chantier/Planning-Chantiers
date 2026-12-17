// ─────────────────────────────────────────────────────────────────────────────
// AFFICHAGE PROVISOIRE — le futur dashboard réutilisera alertesV1 ;
// ne pas mettre de logique ici.
//
// Ce fichier est JETABLE. Le livrable du chantier 09 est le moteur
// src/Renovation/alertesV1.mjs. Cette page n'existe que pour rendre les
// alertes visibles tout de suite à la hiérarchie, qui ouvre l'application.
// Tout ce qui décide d'un niveau, d'un tri, d'un impact ou d'un libellé vit
// dans le module : ici on ne fait que lire deux semaines de relevés et
// afficher ce qu'il renvoie.
//
// Ce que cette page ne fait PAS, volontairement : aucune notification, aucun
// e-mail, aucune écriture, aucun « marquer comme lu » — ce dernier demandera
// une table, il viendra avec les notifications.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState, useEffect, useMemo } from "react";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import { Icon } from "../ui";
// Téléphone : même seuil que le reste de l'application (767 px, hooks.js),
// via la ré-export de Navigation comme Planning.jsx.
import { useIsMobile } from "./Navigation";
// Semaines courante et précédente (horloge de l'appareil) et lecture allégée
// des relevés (chargerRelevesRetenusV2 sur periodeRelevesAlertesV1(semaines)) :
// partagées avec le bloc « Tournée des chantiers » du tableau de bord.
import { semainesAlertesCourantes, chargerRelevesAlertesSemaines } from "./alertesChantiersDonnees";
import { useReglagesMarges } from "./reglagesMarges";
// Choix des semaines (mêmes helpers ISO que le Bilan Semaine), fenêtre de
// lecture, filtre « chantier actif » (estChantierActif) et chaîne
// alertesMargesV2( → alertesV1( : module partagé avec le serveur (projet
// notifications-push, tâche 6), pour que l'écran et le serveur voient les
// MÊMES niveaux sur les relevés de chantier_releves_journaliers.
import { calculerAlertesEcranV1, PRESENTATION_NIVEAUX_ALERTE_V1 } from "./alertesEcranV1.js";
import {
  etatAlertesV1, libelleMotifAlerteV1,
  NIVEAU_CRITIQUE, NIVEAU_A_SURVEILLER, NIVEAU_INFO,
  ETAT_RELEVE_ABSENT,
} from "./alertesV1.js";
import { formaterEurosV1 } from "./pointsAttentionV1.js";
import { retirerLignesHorsEspace } from "../energieChantiers.js";
import { AlertTriangle, Eye, Info, ChevronDown, ChevronUp, ChevronRight, Bell } from "lucide-react";

// Chantiers jamais affichés. C'est une DONNÉE de l'entreprise (DÉPOT est le
// stock interne, pas un chantier), passée en paramètre au moteur — le module
// n'écrit aucun nom en dur dans sa logique.
const CHANTIERS_EXCLUS = ["DÉPOT"];

// Libellés et couleurs des niveaux : PRESENTATION_NIVEAUX_ALERTE_V1, partagés
// avec le bloc « Tournée des chantiers » du tableau de bord ; icônes ici.
const COULEURS = {
  [NIVEAU_CRITIQUE]:     { ...PRESENTATION_NIVEAUX_ALERTE_V1[NIVEAU_CRITIQUE],     icone: AlertTriangle },
  [NIVEAU_A_SURVEILLER]: { ...PRESENTATION_NIVEAUX_ALERTE_V1[NIVEAU_A_SURVEILLER], icone: Eye },
  [NIVEAU_INFO]:         { ...PRESENTATION_NIVEAUX_ALERTE_V1[NIVEAU_INFO],         icone: Info },
};

// Mobile (téléphone) : la carte entière reste la cible du doigt (ouvre la
// fiche chantier) ; on y ajoute une flèche visible, des textes d'au moins
// 12 px et des noms longs qui passent à la ligne. Ordinateur inchangé.
function CarteAlerte({ alerte, T, onOuvrirChantier, isMobile = false }) {
  const c = COULEURS[alerte.niveau] || COULEURS[NIVEAU_INFO];
  const petit = isMobile ? 12 : FONT.xs.size;
  const cliquable = !!onOuvrirChantier;
  return (
    <div
      onClick={() => onOuvrirChantier && onOuvrirChantier(alerte)}
      role={isMobile && cliquable ? "button" : undefined}
      style={{
        background: T.surface, border: `1px solid ${c.bord}`, borderLeft: `3px solid ${c.texte}`,
        borderRadius: RADIUS.lg, padding: isMobile ? "12px 12px 12px 14px" : "12px 14px", marginBottom: 10,
        cursor: cliquable ? "pointer" : "default",
        ...(isMobile ? { display: "flex", alignItems: "center", gap: 10, minHeight: 44,
          WebkitTapHighlightColor: "transparent", touchAction: "manipulation" } : null),
      }}>
      <div style={isMobile ? { flex: 1, minWidth: 0 } : undefined}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <Icon as={c.icone} size={13} color={c.texte}/>
        <span style={{ fontSize: isMobile ? FONT.base.size : FONT.sm.size, fontWeight: 800, color: T.text,
          ...(isMobile ? { overflowWrap: "anywhere", minWidth: 0 } : null) }}>{alerte.nom}</span>
        {alerte.impactEuros != null && (
          <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: c.texte, whiteSpace: "nowrap",
            background: c.fond, border: `1px solid ${c.bord}`, padding: "1px 8px", borderRadius: RADIUS.pill }}>
            {formaterEurosV1(alerte.impactEuros)}
          </span>
        )}
        {alerte.avancement != null && (
          <span style={{ fontSize: petit, color: T.textMuted }}>avancement {alerte.avancement} %</span>
        )}
      </div>

      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 6 }}>
        {alerte.motifs.map(m => (
          <span key={m} style={{ fontSize: petit, fontWeight: 600, color: T.textSub,
            background: T.card, border: `1px solid ${T.border}`, padding: "1px 8px", borderRadius: RADIUS.pill }}>
            {libelleMotifAlerteV1(m)}
          </span>
        ))}
      </div>

      <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.55 }}>
        {alerte.explication}
      </div>

      {/* Drapeau de fiabilité : un FAIT, sans montant de correction. On ignore
          de combien la marge est surestimée, et supposer un taux de frais
          généraux produirait un chiffre inventé. */}
      {alerte.fiabilite && (
        <div style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 8,
          fontSize: petit, fontWeight: 700, color: "#f5a623",
          background: "rgba(245,166,35,.10)", border: "1px solid rgba(245,166,35,.32)",
          padding: "2px 9px", borderRadius: RADIUS.pill }}>
          <Icon as={AlertTriangle} size={10}/>
          {alerte.fiabilite.message}
        </div>
      )}
      </div>
      {isMobile && cliquable && (
        <Icon as={ChevronRight} size={18} color={T.textMuted} aria-label="Ouvrir la fiche chantier"/>
      )}
    </div>
  );
}

export default function PageAlertes({ T, branch = "renovation", onOuvrirChantier = null, referentielChantiers = null, chantiersHorsEspace = null }) {
  const acc = getBranchAccent(branch);
  const isMobile = useIsMobile();
  const [lignes, setLignes] = useState(null); // null = pas encore lu
  const [erreur, setErreur] = useState(null);
  const [infoOuvert, setInfoOuvert] = useState(false);

  // Les deux semaines nécessaires à la comparaison : la courante et la
  // précédente (semainesAlertesV1). Même mécanisme que le Bilan Semaine.
  const semaines = useMemo(() => semainesAlertesCourantes(), []);

  useEffect(() => {
    let annule = false;
    (async () => {
      // Étape 2 des marges (24/10/2026) : relevés JOURNALIERS, du dimanche de
      // la semaine précédente moins trois semaines (un chantier à l'arrêt garde
      // son dernier relevé) au dimanche de la semaine courante, par tranches.
      // Seuls les relevés retenus de chantier_releves_journaliers (dernier par
      // chantier et par semaine) sont téléchargés en entier (06/11/2026) :
      // chargerRelevesRetenusV2 sur periodeRelevesAlertesV1(semaines).
      const { data, error } = await chargerRelevesAlertesSemaines(semaines);
      if (annule) return;
      if (error) { setErreur(error.message); setLignes([]); return; }
      setLignes(data);
    })();
    return () => { annule = true; };
  }, [semaines.join(",")]);

  // Tout le calcul est DÉLÉGUÉ. Le dédoublonnage des relevés vient du module
  // de données, la détection des dérives de pointsAttentionV1 (appelé par
  // alertesV1), le classement d'alertesV1.
  const reglagesMarges = useReglagesMarges();
  const resultat = useMemo(() => {
    if (lignes === null) return null;
    // Même chaîne que le serveur (alertesEcranV1) : préparation des semaines,
    // filtre estChantierActif(), détection alertesMargesV2(, classement alertesV1(.
    // Espace ouvert (Profero Énergie, tâche 3) : les relevés des chantiers de
    // l'autre espace sont retirés AVANT le calcul (aucun calcul ne change).
    return calculerAlertesEcranV1({
      lignes: retirerLignesHorsEspace(lignes, chantiersHorsEspace), semaines,
      seuilsMarges: reglagesMarges.seuilsMarges,
      referentielChantiers,
      exclusions: CHANTIERS_EXCLUS,
    }).resultat;
  }, [lignes, semaines.join(","), reglagesMarges, referentielChantiers, chantiersHorsEspace]);

  const etat = resultat ? etatAlertesV1(resultat) : null;
  const parNiveau = n => (resultat?.alertes || []).filter(a => a.niveau === n);
  const critiques = parNiveau(NIVEAU_CRITIQUE);
  const aSurveiller = parNiveau(NIVEAU_A_SURVEILLER);
  const infos = parNiveau(NIVEAU_INFO);

  return (
    // La page porte son propre défilement (App.jsx coupe le débordement de la
    // zone de contenu) : minHeight 0 + défilement tactile, sinon le bas de la
    // liste reste inatteignable sur téléphone.
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: T.bg,
      padding: isMobile ? "12px 12px calc(40px + env(safe-area-inset-bottom, 0px))" : "18px 16px 40px" }}>
      <div style={{ maxWidth: 860, margin: "0 auto" }}>

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
          <Icon as={Bell} size={18} color={acc.accent}/>
          <h1 style={{ fontSize: FONT.lg.size + 2, fontWeight: 800, color: T.text, margin: 0 }}>Alertes</h1>
          {critiques.length > 0 && (
            <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: "#fff",
              background: "#e15a5a", padding: "1px 9px", borderRadius: RADIUS.pill }}>
              {critiques.length}
            </span>
          )}
        </div>
        <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginBottom: 16, fontStyle: "italic" }}>
          Affichage provisoire — le tableau de bord à venir réutilisera le même moteur.
        </div>

        {lignes === null && (
          <div style={{ color: T.textMuted, textAlign: "center", padding: 40, fontSize: FONT.sm.size }}>
            Lecture des relevés journaliers…
          </div>
        )}

        {erreur && (
          <div style={{ padding: "12px 14px", borderRadius: RADIUS.lg, marginBottom: 14,
            background: "rgba(245,166,35,.08)", border: "1px solid rgba(245,166,35,.35)",
            fontSize: FONT.sm.size, color: T.textSub }}>
            <Icon as={AlertTriangle} size={13} color="#f5a623"/> Le relevé n'a pas pu être lu. Rien n'est affiché : ce n'est pas « aucune alerte ».
          </div>
        )}

        {/* Relevé absent : ton NEUTRE, jamais vert. On ne sait pas, ce n'est
            pas une bonne nouvelle. Le message vient d'etatPointsAttentionV1. */}
        {etat && etat.statut === ETAT_RELEVE_ABSENT && (
          <div style={{ padding: "14px 16px", borderRadius: RADIUS.lg,
            background: T.card, border: `1px solid ${T.border}`, color: T.textSub, fontSize: FONT.sm.size }}>
            {etat.message}
          </div>
        )}

        {etat && etat.statut !== ETAT_RELEVE_ABSENT && (
          <>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: 14 }}>
              {etat.message}
              {resultat.margeSurestimee.length > 0 && (
                <span style={{ color: T.textMuted }}>
                  {" "}· {resultat.margeSurestimee.length} chantier{resultat.margeSurestimee.length > 1 ? "s" : ""} dont la marge est surestimée (frais généraux non renseignés).
                </span>
              )}
            </div>

            {critiques.length > 0 && (
              <section style={{ marginBottom: 18 }}>
                <h2 style={{ fontSize: FONT.sm.size, fontWeight: 800, color: "#e15a5a", margin: "0 0 8px" }}>
                  Critique ({critiques.length})
                </h2>
                {critiques.map(a => <CarteAlerte key={a.chantierId} alerte={a} T={T} onOuvrirChantier={onOuvrirChantier} isMobile={isMobile}/>)}
              </section>
            )}

            {aSurveiller.length > 0 && (
              <section style={{ marginBottom: 18 }}>
                <h2 style={{ fontSize: FONT.sm.size, fontWeight: 800, color: "#f5a623", margin: "0 0 8px" }}>
                  À surveiller ({aSurveiller.length})
                </h2>
                {aSurveiller.map(a => <CarteAlerte key={a.chantierId} alerte={a} T={T} onOuvrirChantier={onOuvrirChantier} isMobile={isMobile}/>)}
              </section>
            )}

            {/* « Info » repliée par défaut : c'est le bruit de fond. Son nombre
                reste visible pour qu'on sache qu'elle n'est pas vide. */}
            {infos.length > 0 && (
              <section>
                <button onClick={() => setInfoOuvert(v => !v)} aria-expanded={infoOuvert}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6,
                    background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
                    padding: "6px 12px", color: T.textSub, fontFamily: "inherit",
                    fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer", marginBottom: 10,
                    // Téléphone : bouton pleine largeur, 44 px de haut, au doigt.
                    ...(isMobile ? { display: "flex", width: "100%", minHeight: 44, padding: "10px 14px",
                      fontSize: FONT.base.size - 1, touchAction: "manipulation" } : null) }}>
                  <Icon as={infoOuvert ? ChevronUp : ChevronDown} size={12}/>
                  Information ({infos.length})
                </button>
                {infoOuvert && infos.map(a => <CarteAlerte key={a.chantierId} alerte={a} T={T} onOuvrirChantier={onOuvrirChantier} isMobile={isMobile}/>)}
              </section>
            )}

            {resultat.alertes.length === 0 && (
              <div style={{ padding: "14px 16px", borderRadius: RADIUS.lg,
                background: T.card, border: `1px dashed ${T.border}`, color: T.textSub, fontSize: FONT.sm.size }}>
                Aucune alerte sur le relevé de cette semaine.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
