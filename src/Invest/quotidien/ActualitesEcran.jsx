// src/Invest/quotidien/ActualitesEcran.jsx — page « Actualités immobilières » de l'espace Invest (décision de Matthieu
// du 14/12/2026). AUCUN accès à la base ni à l'horloge : l'état est calculé par etatActualites() (./actualites.mjs) et
// arrive en props ; chargement dans Actualites.jsx. Téléphone d'abord : une colonne, cartes pleine largeur, liens
// larges ; sur ordinateur la colonne est simplement plafonnée en largeur.
//
// États distincts à l'écran (attribut data-actualites) : chargement, base_pas_a_jour, erreur, jamais, interrompu,
// en_cours, en_retard, aucune_nouveaute, actualites. Encart « Taux du mois » en tête des contenus (data-taux-du-mois)
// quand un élément de la rubrique taux existe, ou en erreur si sa lecture a échoué. Le panneau technique des administrateurs arrive en `panneauAdmin`
// (élément React ou null) : il n'est rendu que si l'écran parent l'a fourni (rôle administrateur Invest).
//
// Marché et presse (décision de Matthieu du 14/12/2026) : encart « Marché immobilier » à côté de « Taux du mois »
// (data-marche-immobilier ; une ligne par indicateur INSEE, data-indicateur, l'échec d'une série sur sa ligne) ; puis,
// après les actualités officielles, « La presse immobilière » (data-presse="presse") en cartes : visuel de l'éditeur chargé depuis SON adresse (referrerPolicy
// no-referrer, chargement différé ; image absente ou cassée → visuel neutre Profero), titre, journal, date, lien dans
// un nouvel onglet. Aucun texte d'article. Usage interne : cet écran n'existe que dans l'espace Invest collaborateurs.
// Les cartes s'affichent par tranches de 30 : bouton « Voir plus d'articles (n restants) » (data-presse-voir-plus) tant
// qu'il en reste ; la seule mémoire de l'écran est ce nombre de cartes visibles (cartesAffichees, module pur).
//
// Taux (décision de Matthieu du 14/12/2026) : « Taux du mois » liste ses sources (data-taux-source : Observatoire
// Crédit Logement / CSA puis Banque de France via la BCE), chacune avec sa mention de source et son mois ; encart
// « Euribor 3 mois » (data-euribor) : moyenne mensuelle BCE, mention de référence, bouton « Euribor du jour (site
// officiel EMMI) » (nouvel onglet) et sa note. Aucune valeur quotidienne de l'EMMI n'est affichée.
//
// Brouillons du quotidien (tâche 16) : la file « Brouillons à valider » arrive en `fileValidation` (élément React ou
// null, FileValidation.jsx) et s'affiche sous l'en-tête, avant les encarts.
import React, { useState } from "react";
import { TEXTES_ACTUALITES, PRESSE_TRANCHE, cartesAffichees } from "./actualites.mjs";

const ROUGE = "#dc2626", ORANGE = "#d97706", BLEU = "#3f6fd1";
const COULEURS = { erreur: ROUGE, attention: ORANGE, info: BLEU };
// Charte Profero (skill portail-client) : bleu nuit, bleu soutenu, or.
const MARINE = "#071426", BLEU_PROFERO = "#133477", OR = "#d6a84c";

/** Visuel neutre Profero : affiché quand le flux ne fournit pas d'image, ou si elle ne se charge pas. */
function VisuelNeutre({ journal }) {
  return (
    <div data-visuel="neutre" aria-hidden
      style={{ width: "100%", height: "100%", background: `linear-gradient(135deg, ${MARINE} 0%, ${BLEU_PROFERO} 100%)`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4 }}>
      <span style={{ color: OR, fontWeight: 800, fontSize: 22, letterSpacing: 3 }}>PROFERO</span>
      {journal && <span style={{ color: "rgba(247,241,229,0.8)", fontSize: 12, textAlign: "center", padding: "0 10px" }}>{journal}</span>}
    </div>
  );
}

/** Visuel d'une carte : image de l'éditeur (adresse d'origine), visuel neutre si absente ou cassée. */
function Visuel({ image, journal }) {
  const [casse, setCasse] = useState(false);
  if (!image || casse) return <VisuelNeutre journal={journal} />;
  return (
    <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" data-visuel="editeur"
      onError={() => setCasse(true)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
  );
}

/** Une valeur de taux (Taux du mois, Euribor) : titre lié à la source, alerte éventuelle, mention de source. */
function LigneTaux({ T, l }) {
  return (
    <li data-taux-source={l.id} data-taux-etat={l.ton === "erreur" ? "echec" : "valeur"}>
      {l.titre ? (
        <a href={l.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.text, fontWeight: 700, textDecoration: "none", display: "block", fontSize: 16 }}>
          {l.titre} <span aria-hidden style={{ color: T.accent || BLEU }}>↗</span>
        </a>
      ) : <div style={{ fontWeight: 700, fontSize: 15 }}>{l.source}</div>}
      {l.alerte && <div role="alert" style={{ color: ROUGE, fontSize: 12.5, fontWeight: 700, marginTop: 2 }}>{l.alerte}</div>}
      {l.resume && <div style={{ color: T.textSub || T.textMuted, fontSize: 13.5, marginTop: 4 }}>{l.resume}</div>}
      <div style={{ color: T.textMuted, fontSize: 12, marginTop: 6, display: "flex", flexWrap: "wrap", gap: "4px 10px" }}>
        <span data-taux-mention>{l.mention}</span>
        {l.lien && <a href={l.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.accent || BLEU }}>Lire à la source</a>}
      </div>
    </li>
  );
}

function BlocPresse({ T, bloc, titre, famille, carte }) {
  const [nbVisibles, setNbVisibles] = useState(PRESSE_TRANCHE);
  if (!bloc) return null;
  const couleur = COULEURS[bloc.ton];
  const vue = cartesAffichees(bloc, nbVisibles);
  return (
    <section data-presse={famille} data-presse-etat={bloc.erreur ? "erreur" : bloc.vide ? "vide" : "titres"} style={{ marginBottom: 22 }}>
      <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: T.accent || BLEU, margin: "0 0 6px" }}>{titre}</h2>
      <div style={{ fontSize: 12, color: T.textMuted, fontStyle: "italic", marginBottom: 8 }}>{TEXTES_ACTUALITES.presseAvertissement}</div>
      {bloc.erreur && <div role="alert" style={{ ...carte, borderLeft: `4px solid ${ROUGE}`, color: ROUGE }}>{bloc.erreur}</div>}
      {!bloc.erreur && bloc.lignes.length > 0 && (
        <div role={bloc.ton === "erreur" ? "alert" : "status"} data-presse-lignes
          style={{ ...carte, marginBottom: 10, borderLeft: `4px solid ${couleur || T.border}`, color: couleur || T.text, padding: "8px 12px", fontSize: 13 }}>
          {bloc.lignes.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}
      {vue.cartes.length > 0 && (
        <ul data-presse-cartes={vue.cartes.length} style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
          {vue.cartes.map((c, i) => (
            <li key={`${c.lien}-${i}`} style={{ ...carte, padding: 0, overflow: "hidden" }}>
              <a href={c.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.text, textDecoration: "none", display: "flex", flexDirection: "column", height: "100%" }}>
                <div style={{ aspectRatio: "16 / 9", width: "100%", background: MARINE, overflow: "hidden" }}><Visuel image={c.image} journal={c.journal} /></div>
                <div style={{ padding: "10px 12px 12px", display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                  <span style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.35 }}>{c.titre}</span>
                  <span style={{ color: T.textMuted, fontSize: 12, marginTop: "auto" }}>
                    <span data-journal>{c.journal}</span> · {c.date ? c.date : TEXTES_ACTUALITES.dateInconnue} <span aria-hidden style={{ color: T.accent || BLEU }}>↗</span>
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
      {vue.bouton && (
        <button type="button" data-presse-voir-plus={vue.restantes} onClick={() => setNbVisibles(vue.bouton.suivant)}
          style={{ display: "block", width: "100%", marginTop: 12, minHeight: 44, padding: "10px 14px", borderRadius: 10, border: `1px solid ${T.accent || BLEU}`,
            background: "transparent", color: T.accent || BLEU, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          {vue.bouton.libelle}
        </button>
      )}
    </section>
  );
}

export default function ActualitesEcran({ T, etat, panneauAdmin = null, onActualiser = null, fileValidation = null }) {
  const e = etat || { etat: "chargement", ton: "neutre", titre: TEXTES_ACTUALITES.titre, entete: [TEXTES_ACTUALITES.chargement], sections: [], nonLues: 0 };
  const couleur = COULEURS[e.ton];
  const carte = { background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 14px" };
  return (
    <div data-actualites={e.etat} style={{ padding: "16px 14px 40px", maxWidth: 820, margin: "0 auto", color: T.text, fontSize: 14, lineHeight: 1.5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: 0.3 }}>{e.titre || TEXTES_ACTUALITES.titre}</h1>
        {onActualiser && (
          <button type="button" onClick={onActualiser} disabled={e.etat === "chargement"}
            style={{ padding: "8px 14px", minHeight: 36, borderRadius: 8, border: `1px solid ${T.border}`, background: "transparent", color: T.text, cursor: "pointer", fontSize: 13 }}>
            Actualiser
          </button>
        )}
      </div>
      <div style={{ fontSize: 13, color: T.textSub || T.textMuted, marginBottom: 6 }}>{TEXTES_ACTUALITES.sousTitre}</div>
      <div data-actualites-avertissement style={{ fontSize: 12.5, color: T.textMuted, fontStyle: "italic", marginBottom: 14 }}>{TEXTES_ACTUALITES.avertissement}</div>

      <div role={e.ton === "erreur" ? "alert" : "status"} data-actualites-ton={e.ton}
        style={{ ...carte, marginBottom: 16, borderLeft: `4px solid ${couleur || T.border}`, background: couleur ? `${couleur}14` : (T.surface || T.card) }}>
        {e.entete.map((l, i) => <div key={i} style={{ color: i === 0 && couleur ? couleur : T.text, fontWeight: i === 0 && couleur ? 700 : 400, marginTop: i ? 4 : 0 }}>{l}</div>)}
      </div>

      {fileValidation}

      {(e.taux || e.euribor || e.marche) && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12, marginBottom: 20, alignItems: "start" }}>
      {e.taux && (
        <section data-taux-du-mois={e.taux.erreur ? "erreur" : "valeur"} role={e.taux.erreur ? "alert" : undefined}
          style={{ ...carte, borderLeft: `4px solid ${e.taux.erreur ? ROUGE : (T.accent || BLEU)}` }}>
          <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: e.taux.erreur ? ROUGE : (T.accent || BLEU), margin: "0 0 8px" }}>{TEXTES_ACTUALITES.tauxTitre}</h2>
          {e.taux.erreur ? <div style={{ color: ROUGE }}>{e.taux.erreur}</div> : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
              {e.taux.lignes.map((l) => <LigneTaux key={l.id} T={T} l={l} />)}
            </ul>
          )}
        </section>
      )}
      {e.euribor && (
        <section data-euribor={e.euribor.erreur ? "erreur" : "valeur"} role={e.euribor.erreur ? "alert" : undefined}
          style={{ ...carte, borderLeft: `4px solid ${e.euribor.erreur ? ROUGE : (T.accent || BLEU)}` }}>
          <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: e.euribor.erreur ? ROUGE : (T.accent || BLEU), margin: "0 0 8px" }}>{TEXTES_ACTUALITES.euriborTitre}</h2>
          {e.euribor.erreur ? <div style={{ color: ROUGE }}>{e.euribor.erreur}</div> : (
            <>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                <LigneTaux T={T} l={{ ...e.euribor, id: "euribor" }} />
              </ul>
              <a href={e.euribor.bouton.url} target="_blank" rel="noopener noreferrer" data-euribor-emmi
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10, minHeight: 44, padding: "10px 14px", borderRadius: 10,
                  border: `1px solid ${T.accent || BLEU}`, color: T.accent || BLEU, fontWeight: 700, textDecoration: "none", fontSize: 14, textAlign: "center" }}>
                {e.euribor.bouton.libelle} <span aria-hidden>↗</span>
              </a>
              <div data-euribor-note style={{ color: T.textMuted, fontSize: 12, marginTop: 6 }}>{e.euribor.note}</div>
            </>
          )}
        </section>
      )}
      {e.marche && (
        <section data-marche-immobilier={e.marche.erreur ? "erreur" : "valeurs"} role={e.marche.erreur ? "alert" : undefined}
          style={{ ...carte, borderLeft: `4px solid ${e.marche.erreur ? ROUGE : (T.accent || BLEU)}` }}>
          <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: e.marche.erreur ? ROUGE : (T.accent || BLEU), margin: "0 0 8px" }}>{TEXTES_ACTUALITES.marcheTitre}</h2>
          {e.marche.erreur ? <div style={{ color: ROUGE }}>{e.marche.erreur}</div> : (
            <>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {e.marche.lignes.map((l) => (
                  <li key={l.id} data-indicateur={l.id} data-indicateur-etat={l.ton === "erreur" ? "echec" : l.titre ? "valeur" : "jamais"}>
                    {l.titre ? (
                      <a href={l.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.text, fontWeight: 700, textDecoration: "none", display: "block", fontSize: 14 }}>
                        {l.titre} <span aria-hidden style={{ color: T.accent || BLEU }}>↗</span>
                      </a>
                    ) : <div style={{ fontWeight: 700, fontSize: 14 }}>{l.nom}</div>}
                    {l.alerte && <div style={{ color: l.ton === "erreur" ? ROUGE : T.textMuted, fontSize: 12.5, fontWeight: l.ton === "erreur" ? 700 : 400 }}>{l.alerte}</div>}
                  </li>
                ))}
              </ul>
              <div data-marche-mention style={{ color: T.textMuted, fontSize: 12, marginTop: 8 }}>{e.marche.mention}</div>
            </>
          )}
        </section>
      )}
      </div>}

      {e.sections.map((s) => (
        <section key={s.titre} style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: T.accent || BLEU, margin: "0 0 10px" }}>{s.titre}</h2>
          {s.groupes.map((g) => (
            <div key={g.rubrique} data-rubrique={g.rubrique} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{g.libelle}</div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {g.elements.map((el, i) => (
                  <li key={`${el.lien}-${i}`} style={carte}>
                    <a href={el.lien} target="_blank" rel="noopener noreferrer"
                      style={{ color: T.text, fontWeight: 700, textDecoration: "none", display: "block", fontSize: 15 }}>
                      {el.titre} <span aria-hidden style={{ color: T.accent || BLEU }}>↗</span>
                    </a>
                    {el.resume && <div style={{ color: T.textSub || T.textMuted, fontSize: 13.5, marginTop: 4 }}>{el.resume}</div>}
                    <div style={{ color: T.textMuted, fontSize: 12, marginTop: 6, display: "flex", flexWrap: "wrap", gap: "4px 10px", alignItems: "center" }}>
                      <span>{el.source}</span>
                      <span>{el.date ? `Publié le ${el.date}` : TEXTES_ACTUALITES.dateInconnue}</span>
                      {el.weekEnd && <span data-week-end style={{ padding: "1px 8px", borderRadius: 10, border: `1px solid ${T.accent || BLEU}`, color: T.accent || BLEU, fontWeight: 700 }}>{TEXTES_ACTUALITES.weekEnd}</span>}
                      <a href={el.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.accent || BLEU }}>Lire à la source</a>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      <BlocPresse T={T} bloc={e.presse} titre={TEXTES_ACTUALITES.presseTitre} famille="presse" carte={carte} />

      {panneauAdmin && (
        <details data-panneau-admin style={{ ...carte, marginTop: 24 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14, minHeight: 28 }}>{TEXTES_ACTUALITES.panneauAdmin}</summary>
          <div style={{ marginTop: 12 }}>{panneauAdmin}</div>
        </details>
      )}
    </div>
  );
}
