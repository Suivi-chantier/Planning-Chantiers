// src/Portail/polices.js — police de l'espace client (Manrope, habillage « Clarté Profero »), servie par
// l'application elle-même (paquet @fontsource, fichiers copiés par la construction Vite) : aucune requête
// vers Google Fonts, affichage identique hors ligne. Jeu latin seulement (accents français, apostrophe
// typographique et symbole euro compris). Graisses utilisées par les styles de l'espace : 400 à 800.
// Ces feuilles ne déclarent que des @font-face : rien ne change tant qu'un écran du portail ne s'affiche pas.
// Importé par les parties construites par Vite (PortailClient.jsx pour le client, App.jsx pour l'aperçu du
// bureau) : jamais par un module d'affichage lu par les contrôles en Node.
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/manrope/latin-800.css";
