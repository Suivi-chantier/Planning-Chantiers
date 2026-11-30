// src/Invest/ficheClientInvestisseur.mjs — construction du HTML de la « Fiche
// client » investisseur (bouton « Fiche client » du Simulateur).
//
// Extrait tel quel de `openFicheClientInvestisseurPDF` (`_shared.jsx`) pour
// pouvoir être vérifié sans navigateur (Opportunités investisseurs, tâche 4).
// La fenêtre, l'impression et la date du jour restent dans `_shared.jsx`.
//
// Document destiné au client : il ne montre NI le prix négocié / prix d'achat,
// NI le budget travaux (montant), même si l'appelant les fournit. Le coût total
// de l'opération (investissement global) reste affiché.
//
// Module pur : aucune base, aucune horloge, aucun effet de bord.

import { GESTION_PRICES } from "./calcul/constantesSimulation.mjs";

/** Champs qui ne doivent jamais apparaître sur la fiche client. */
export const CHAMPS_MASQUES_FICHE_CLIENT = Object.freeze(["prixAchat", "prixNegocie", "budgetTravaux"]);

/**
 * @param {object} data  données de la fiche ; `dateEdition` (texte) est fourni
 *                       par l'appelant. `prixAchat`, `prixNegocie` et
 *                       `budgetTravaux` sont ignorés s'ils sont transmis.
 * @returns {string} document HTML complet
 */
export function construireHtmlFicheClientInvestisseur(data = {}) {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
  const fmtN = (v) => num(v).toLocaleString("fr-FR", { maximumFractionDigits: 0 });
  const fmtE = (v) => num(v) !== 0 ? `${fmtN(v)} €` : "—";
  const fmtPct = (v) => Number.isFinite(Number(v)) ? `${Number(v).toFixed(2).replace(".", ",")} %` : "—";
  const fmtM2 = (v) => Number.isFinite(Number(v)) && Number(v) > 0 ? `${fmtN(v)} €` : "—";

  const title = data.title || "Fiche investisseur";
  const address = data.address || "";
  const dateEdition = data.dateEdition || "";
  const subtitle = data.subtitle || "Analyse de Rentabilité";
  const client = data.client || "";
  const lots = Array.isArray(data.lots) ? data.lots.filter(l => (l?.type || "") !== "Sélectionner") : [];

  const surface = num(data.surface);
  const logements = data.logements ?? lots.length;
  const coutTotal = num(data.coutTotal);
  const totLoyer = data.totLoyer !== undefined ? num(data.totLoyer) : lots.reduce((s,l)=>s+num(l.loyer),0);
  const totLoyerAn = data.totLoyerAn !== undefined ? num(data.totLoyerAn) : totLoyer * 12;
  const chargesAnnuelles = num(data.chargesAnnuelles);
  const annuiteS1 = num(data.annuiteS1);
  const mensualiteS1 = num(data.mensualiteS1);
  const cashflowS1 = num(data.cashflowS1);
  const rendementBrutPct = Number.isFinite(Number(data.rendementBrutPct)) ? Number(data.rendementBrutPct) : (coutTotal > 0 ? (totLoyerAn / coutTotal) * 100 : 0);
  const rendementNetPct = Number.isFinite(Number(data.rendementNetPct)) ? Number(data.rendementNetPct) : (coutTotal > 0 ? ((totLoyerAn - chargesAnnuelles) / coutTotal) * 100 : 0);
  const pointEquilibreMois = Number.isFinite(Number(data.pointEquilibreMois)) ? Number(data.pointEquilibreMois) : (totLoyerAn > 0 ? ((chargesAnnuelles + annuiteS1) / totLoyerAn) * 12 : 0);
  const margeSecuritePct = Number.isFinite(Number(data.margeSecuritePct)) ? Number(data.margeSecuritePct) : (totLoyerAn > 0 ? (1 - ((chargesAnnuelles + annuiteS1) / totLoyerAn)) * 100 : 0);
  const totalGestionMois = data.totalGestionMois !== undefined ? num(data.totalGestionMois) : lots.reduce((s,l)=>s+num(l.gestion),0);

  const maxLoyer = Math.max(1, ...lots.map(l => num(l.loyer)));
  const barAreaW = 330;
  const barGap = lots.length > 1 ? Math.min(28, Math.max(3, 140 / lots.length)) : 20;
  const barW = lots.length ? Math.max(6, Math.min(42, (barAreaW - barGap * Math.max(0, lots.length - 1)) / lots.length)) : 28;
  const totalBarsW = lots.length * barW + Math.max(0, lots.length - 1) * barGap;
  const startX = Math.max(36, (420 - totalBarsW) / 2);
  const showBarVal = (barW + barGap) >= 30;
  const barsSvg = lots.map((l,i) => {
    const h = Math.max(6, (num(l.loyer) / maxLoyer) * 150);
    const x = startX + i * (barW + barGap);
    const y = 178 - h;
    return `<g>${showBarVal ? `<text x="${x + barW/2}" y="${Math.max(14, y-8)}" text-anchor="middle" class="svg-val">${fmtN(l.loyer)}</text>` : ""}<rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="3" class="bar"/><text x="${x + barW/2}" y="206" text-anchor="middle" class="svg-lbl">${lots.length > 8 ? i+1 : `Appt ${i+1}`}</text></g>`;
  }).join("");

  const years = Array.from({length:8}, (_,i)=>i+1);
  const loyersCumules = years.map(y => totLoyerAn * y);
  const cfCumules = years.map(y => cashflowS1 * 12 * y);
  const maxProjection = Math.max(1, ...loyersCumules, ...cfCumules.map(v => Math.max(0, v)));
  const chartX = (i) => 36 + (i * 330 / 7);
  const chartY = (v) => 178 - (Math.max(0, num(v)) / maxProjection) * 140;
  const pointsLoyers = loyersCumules.map((v,i)=>`${chartX(i)},${chartY(v)}`).join(" ");
  const pointsCF = cfCumules.map((v,i)=>`${chartX(i)},${chartY(v)}`).join(" ");
  const dotsLoyers = loyersCumules.map((v,i)=>`<circle cx="${chartX(i)}" cy="${chartY(v)}" r="3" class="dot-blue"/>`).join("");
  const dotsCF = cfCumules.map((v,i)=>`<circle cx="${chartX(i)}" cy="${chartY(v)}" r="3" class="dot-green"/>`).join("");
  const yearLabels = years.map((y,i)=>`<text x="${chartX(i)}" y="206" text-anchor="middle" class="svg-lbl">An ${y}</text>`).join("");

  const lotRows = lots.map((l,i) => {
    const gestion = l.gestion !== undefined ? num(l.gestion) : (l.type && GESTION_PRICES?.[l.type] ? GESTION_PRICES[l.type] : 0);
    return `<tr><td>Appartement ${i+1}${l.comment ? ` — <span class="muted">${esc(l.comment)}</span>` : ""}</td><td>${esc(l.type || "—")}</td><td>${esc(l.niveau || "—")}</td><td class="right">${num(l.m2) > 0 ? `${fmtN(l.m2)} m²` : "—"}</td><td class="right green">${fmtE(l.loyer)}</td><td class="right orange">${gestion > 0 ? fmtE(gestion) : "—"}</td></tr>`;
  }).join("");

  const description = data.description || "Projet d’investissement immobilier avec analyse de rentabilité, loyers cibles, financement et points de vigilance.";
  const travaux = data.travaux || "Travaux à préciser selon visite, devis et diagnostics.";
  const atouts = data.atouts || "Stratégie à confirmer selon objectifs patrimoniaux, financement et validation technique.";
  const recommandation = data.recommandation || "Analyse à valider";

  const indicRows = [
    ["Loyers bruts annuels", fmtE(totLoyerAn)],
    ["Charges d'exploitation", fmtE(chargesAnnuelles)],
    ["Annuité S1", fmtE(annuiteS1)],
    ["Rentabilité brute", fmtPct(rendementBrutPct), "blue"],
    ["Rentabilité nette", fmtPct(rendementNetPct), "green"],
    ["Cash-flow mensuel S1", fmtE(cashflowS1), cashflowS1 >= 0 ? "green" : "orange"],
    ["Cash-flow annuel S1", fmtE(cashflowS1 * 12)],
    ["Point d'équilibre", pointEquilibreMois > 0 ? `${pointEquilibreMois.toFixed(1).replace(".", ",")} mois/an` : "—"],
    ["Marge de sécurité", Number.isFinite(margeSecuritePct) ? `${margeSecuritePct.toFixed(1).replace(".", ",")} %` : "—", margeSecuritePct >= 20 ? "green" : "orange"],
  ].map(([l,v,cls])=>`<tr><td>${esc(l)}</td><td class="right ${cls||""}">${esc(v)}</td></tr>`).join("");

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Fiche Investisseur — ${esc(title)}</title>
    <style>
      *{box-sizing:border-box} body{margin:0;background:#eef1f6;color:#19243a;font-family:'Arial Narrow','Barlow Condensed',Arial,sans-serif;font-size:12px;line-height:1.32} .page{width:794px;min-height:1123px;margin:0 auto;background:white;padding:22px 24px 18px;position:relative} .no-print{position:fixed;top:14px;right:14px;z-index:10;display:flex;gap:8px}.btn{border:0;border-radius:8px;padding:10px 15px;font-weight:800;cursor:pointer}.btn.primary{background:#17365f;color:white}.btn.light{background:white;color:#17365f;border:1px solid #d8dce6}.top{display:flex;align-items:flex-start;justify-content:space-between;border-bottom:4px solid #17365f;padding-bottom:15px;margin-bottom:18px}.brand{display:flex;align-items:center;gap:10px}.logo{width:45px;height:45px;border-radius:9px;background:#0e1525;display:flex;align-items:center;justify-content:center;color:#4070e8;font-weight:900}.brand-title{font-weight:900;color:#1d4f90;letter-spacing:.3px}.brand-sub{font-size:10px;color:#7e8798;margin-top:2px}.doc-title{text-align:right}.doc-title h1{margin:0;font-size:22px;line-height:1.05;color:#19243a}.doc-title .sub{font-size:14px;color:#1d4f90;font-weight:800;margin-top:4px}.doc-title .date{font-size:10px;color:#8a93a5;margin-top:3px}.client{font-size:10px;color:#5f6d84;margin-top:3px}.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:11px;margin-bottom:17px}.kpi{border-left:4px solid #1d4f90;background:#fbfcfe;border-radius:9px;padding:12px 9px;box-shadow:0 1px 5px rgba(15,35,65,.08)}.kpi.green{border-color:#2aa66a}.kpi.blue{border-color:#1d4f90}.kpi.gold{border-color:#d2a92b}.kpi .val{font-size:21px;font-weight:900;letter-spacing:-.7px;color:#1d4f90}.kpi.green .val{color:#18945b}.kpi.gold .val{color:#c79b21}.kpi .lbl{font-size:9px;color:#7e8798;text-transform:uppercase;font-weight:900;margin-top:4px;letter-spacing:.35px}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px}.card{border:1px solid #e5eaf2;border-radius:7px;overflow:hidden;background:white}.hd{background:#17365f;color:white;font-weight:900;text-transform:uppercase;letter-spacing:.45px;font-size:12px;padding:8px 10px}.bd{padding:12px}.metrics{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px}.mini-label{font-size:9px;color:#8b94a6;text-transform:uppercase;font-weight:900;letter-spacing:.45px}.mini-val{font-size:16px;font-weight:900;color:#19243a;margin-top:2px}.finance-box{margin-top:13px;background:#f1f5ff;border-left:4px solid #1d4f90;border-radius:5px;padding:10px;color:#17365f;font-size:10px;line-height:1.45}.svg-val{font:800 10px Arial;fill:#17365f}.svg-lbl{font:700 9px Arial;fill:#758197}.bar{fill:#1d4f90}.axis{stroke:#e7ebf2;stroke-width:1}.line-blue{fill:none;stroke:#1d4f90;stroke-width:3}.line-green{fill:none;stroke:#18945b;stroke-width:3}.dot-blue{fill:#1d4f90}.dot-green{fill:#18945b}.legend{display:flex;gap:16px;font-size:9px;color:#7d8798;margin-left:34px;margin-bottom:4px}.legend span:before{content:"";display:inline-block;width:10px;height:6px;margin-right:5px;border-radius:2px;vertical-align:1px}.legend .blue:before{background:#1d4f90}.legend .green:before{background:#18945b}table{width:100%;border-collapse:collapse}.lots th{background:#17365f;color:white;text-align:left;font-size:9px;text-transform:uppercase;padding:7px 8px}.lots td{border-bottom:1px solid #e7ebf2;padding:7px 8px;font-size:11px}.lots tr:nth-child(even) td{background:#f8fafd}.lots .total td{background:#17365f!important;color:white;font-weight:900}.right{text-align:right}.green{color:#18945b!important;font-weight:900}.blue{color:#1d4f90!important;font-weight:900}.orange{color:#c56d1f!important;font-weight:900}.muted{color:#8a93a5;font-size:9px}.indics td{padding:7px 8px;border-bottom:1px solid #e8ecf3;font-size:11px}.indics tr:nth-child(even) td{background:#f8fafd}.appreciation{margin-top:17px}.app-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.app-card{border:1px solid #e7ebf2;border-top:4px solid #1d4f90;border-radius:8px;padding:12px;background:#fbfcfe;min-height:100px}.app-card.gold{border-top-color:#d2a92b}.app-card.green{border-top-color:#18945b}.app-title{font-weight:900;font-size:12px;margin-bottom:8px;color:#19243a}.app-txt{font-size:10px;color:#5f6d84;line-height:1.55;white-space:pre-wrap}.footer{position:absolute;left:24px;right:24px;bottom:12px;border-top:3px solid #17365f;padding-top:8px;display:flex;justify-content:space-between;color:#8a93a5;font-size:9px}.footer b{color:#17365f}.recommend{display:inline-block;background:#eaf7f0;color:#18945b;border:1px solid #b9e6cc;border-radius:999px;padding:3px 9px;font-weight:900;font-size:10px;margin-top:6px}@media print{body{background:white}.no-print{display:none}.page{width:auto;min-height:auto;margin:0;padding:9mm 10mm 8mm;box-shadow:none}@page{size:A4 portrait;margin:0}.footer{bottom:5mm;left:10mm;right:10mm}.card,.app-card{break-inside:avoid}}
    </style></head><body>
      <div class="no-print"><button class="btn light" onclick="window.close()">Fermer</button><button class="btn primary" onclick="window.print()">Télécharger en PDF</button></div>
      <div class="page">
        <div class="top"><div class="brand"><div class="logo">PI</div><div><div class="brand-title">PROFERO INVEST</div><div class="brand-sub">Fiche Projet Investissement</div></div></div><div class="doc-title"><h1>${esc(title)}</h1><div class="sub">${esc(subtitle)}</div><div class="date">Généré le ${esc(dateEdition)}</div>${client ? `<div class="client">Présenté à : ${esc(client)}</div>` : ""}${address ? `<div class="client">📍 ${esc(address)}</div>` : ""}</div></div>
        <div class="kpis"><div class="kpi green"><div class="val">${fmtPct(rendementBrutPct)}</div><div class="lbl">Rendement brut</div></div><div class="kpi green"><div class="val">${fmtPct(rendementNetPct)}</div><div class="lbl">Rendement net</div></div><div class="kpi green"><div class="val">${fmtE(cashflowS1)}/mois</div><div class="lbl">Cash-flow S1</div></div><div class="kpi blue"><div class="val">${fmtE(coutTotal)}</div><div class="lbl">Coût total opération</div></div><div class="kpi gold"><div class="val">${fmtE(totLoyer)}/mois</div><div class="lbl">Rentrée locative</div></div></div>
        <div class="grid2"><div class="card"><div class="hd">🏢 Description du projet</div><div class="bd"><div class="metrics"><div><div class="mini-label">Surface</div><div class="mini-val">${surface ? `${fmtN(surface)} m²` : "—"}</div></div><div><div class="mini-label">Logements</div><div class="mini-val">${logements || "—"}</div></div><div><div class="mini-label">Coût total opération</div><div class="mini-val">${fmtE(coutTotal)}</div></div><div><div class="mini-label">Opération/m²</div><div class="mini-val">${surface ? fmtM2(coutTotal/surface) : "—"}</div></div></div><div class="finance-box"><b>FINANCEMENT S1</b><br/>Apport : ${fmtE(data.apportS1)} · Taux : ${data.tauxS1 ? `${String(data.tauxS1).replace(".", ",")} %` : "—"} · Durée : ${data.dureeS1 ? `${data.dureeS1} ans` : "—"}<br/>Mensualité : ${fmtE(mensualiteS1)} · Annuité : ${fmtE(annuiteS1)}</div></div></div><div class="card"><div class="hd">📊 Loyers mensuels par logement (€)</div><div class="bd"><svg viewBox="0 0 420 225" width="100%" height="225" role="img"><line x1="36" y1="178" x2="390" y2="178" class="axis"/><line x1="36" y1="128" x2="390" y2="128" class="axis"/><line x1="36" y1="78" x2="390" y2="78" class="axis"/>${barsSvg || `<text x="210" y="112" text-anchor="middle" class="svg-lbl">Aucun lot renseigné</text>`}</svg></div></div></div>
        <div class="card" style="margin-bottom:16px"><div class="hd">🏘️ Détail des ${lots.length || 0} logements</div><table class="lots"><thead><tr><th>Désignation</th><th>Type</th><th>Niveau</th><th class="right">Surface</th><th class="right">Loyer/mois</th><th class="right">Gestion</th></tr></thead><tbody>${lotRows || `<tr><td colspan="6" style="text-align:center;color:#8a93a5;padding:18px">Aucun lot renseigné</td></tr>`}<tr class="total"><td>TOTAL</td><td colspan="2">${lots.length} lot${lots.length>1?"s":""}</td><td class="right">${surface ? `${fmtN(surface)} m²` : "—"}</td><td class="right">${fmtE(totLoyer)}/mois</td><td class="right">${totalGestionMois ? `${fmtE(totalGestionMois)}/mois` : "—"}</td></tr></tbody></table></div>
        <div class="grid2"><div class="card"><div class="hd">📈 Projection cumulée — 8 ans</div><div class="bd"><div class="legend"><span class="blue">Revenus cumulés</span><span class="green">Cash-flow cumulé</span></div><svg viewBox="0 0 420 225" width="100%" height="225"><line x1="36" y1="178" x2="390" y2="178" class="axis"/><line x1="36" y1="128" x2="390" y2="128" class="axis"/><line x1="36" y1="78" x2="390" y2="78" class="axis"/><polyline points="${pointsLoyers}" class="line-blue"/>${dotsLoyers}<polyline points="${pointsCF}" class="line-green"/>${dotsCF}${yearLabels}</svg></div></div><div class="card"><div class="hd">⚖️ Indicateurs clés</div><table class="indics"><tbody>${indicRows}</tbody></table></div></div>
        <div class="appreciation"><div class="card"><div class="hd">🎯 Notre appréciation <span class="recommend">${esc(recommandation)}</span></div><div class="bd"><div class="app-grid"><div class="app-card"><div class="app-title">🏢 Description du Projet</div><div class="app-txt">${esc(description)}</div></div><div class="app-card gold"><div class="app-title">🔨 Travaux Prévus</div><div class="app-txt">${esc(travaux)}</div></div><div class="app-card green"><div class="app-title">🎯 Atouts & Stratégie</div><div class="app-txt">${esc(atouts)}</div></div></div></div></div></div>
        <div class="footer"><div><b>Profero Invest</b></div><div>Transformer vos ambitions en investissements réussis</div><div>Document généré le ${esc(dateEdition)}</div></div>
      </div>
    </body></html>`;
}
