# Chantier 5 : commandes de la carte en verre (à valider)

Captures avant / après, carte des clients, base de test : `avant-*.png`, `apres-*.png` (1440 px Plan, Aérien, plein écran ; 390 px Plan, Aérien).

- Un seul style, dans `globals.css` (`.map-glass`, `.map-glass-button`, variables `--map-glass-*`) : crème à 66 % avec flou et saturation, bordure claire de 1 px, ombre douce, coins de 12 px. Appliqué au zoom et à la mention de Leaflet, à Plan / Aérien, aux quatre boutons de droite, au navigateur « N localisés » avec « % fiable », à la légende.
- Encre brune `#3d2b1f` : au moins 5,5:1 même sur un fond noir (6,4:1 sur la mer).
- Actif (Plan / Aérien choisi, plein écran, outils, « autour de moi ») : teinte orange du thème, translucide, liseré orange. Survol : verre plus opaque. Focus clavier : contour orange et halo blanc. Désactivé : 55 %.
- Sans flou (navigateur ancien) : fond presque plein (94 %).
- Aucun rétrécissement au clic. Marqueurs et groupes inchangés.
- Le zoom et la mention passent aussi en verre sur les autres cartes (tournées), même style partout.

## Retouche du 2026-12-17 (retour de Loïc)

- Plus transparent : crème de 58 % à 46 % en dégradé, flou 18 px, fond flouté éclairci pour garder le contraste.
- Zoom : « + » et « − » dessinés (traits Lucide) au lieu des caractères de Leaflet.
- Captures : `v2-1440-aerien.png`, `v2-390-plan.png`.
