# Style Studio — la charte visuelle de Borne

Le style de tous nos écrans de gestion (réglages, admin, outils gérant).
Les écrans **clients** gardent les couleurs du restaurant ; tout ce qui est **gestion** suit cette charte.

Composants prêts à l'emploi : `src/ui/studio.tsx`. Variables : `src/index.css` (`.studio`).

| Composant | Rôle |
|---|---|
| `StudioPage` | Fond et police de toute page de gestion |
| `StudioCard` + `StudioRow` | Groupe de réglages : libellé, valeur ou statut, interrupteur, chevron |
| `StudioTile` | Grande tuile de navigation avec point d'état |
| `StudioButton` | Pilule : `primary` (blanc), `secondary`, `danger` |
| `StudioSheet` | Fenêtre au-dessus de la page (titre, contenu, deux boutons en pied) |
| `StudioChoice` | Option à cocher dans une liste |
| `StudioInput`, `StudioKeypad` | Saisie de texte, pavé de code |
| `StudioSegmented` | Choix sur une ligne (2 à 4 options courtes) |
| `StudioChip` | Étiquette à cocher (filtres) |
| `StudioStatus`, `StudioNote`, `StudioSectionTitle` | Point + mot, petite aide, titre de groupe |

Toute nouvelle page de gestion les utilise ; on n'invente pas de nouveau style à côté.

---

## Esprit

Inspiré de Spotify, Apple et Linear : **sombre, mat, typographique, calme**.
Ce qui donne un air « fait par une IA » et bas de gamme est interdit :

| Interdit | À la place |
|---|---|
| Icône dans un carré de couleur devant chaque ligne | Rien. Le texte suffit. |
| Emojis | Jamais dans l'interface de gestion. |
| Phrase d'explication sous chaque réglage | Un libellé court. L'aide n'apparaît qu'au toucher si c'est vraiment nécessaire. |
| Une couleur par section, dégradés, ombres portées partout | Une seule couleur d'accent, surfaces plates. |
| TITRES EN MAJUSCULES espacées | Casse normale, gras, serré. |
| Badges « OK / Erreur » encadrés | Un point de couleur + un mot. |

## Couleurs

| Rôle | Valeur | Variable |
|---|---|---|
| Fond de page | `#0B0B0D` | `--st-bg` |
| Carte | `#161619` | `--st-card` |
| Carte touchée / champ | `#202024` | `--st-raised` |
| Filet de séparation | `rgba(255,255,255,0.07)` | `--st-line` |
| Texte | `#F4F4F6` | `--st-text` |
| Texte secondaire (valeurs) | `#9C9CA3` | `--st-text-2` |
| Texte discret (légendes) | `#64646B` | `--st-text-3` |
| **Accent Borne** (actif, interrupteurs, OK) | `#2BD67B` | `--st-accent` |
| Attention | `#FFB224` | `--st-warn` |
| Danger | `#FF5A5F` | `--st-danger` |

Seule exception de couleur : le **logo du restaurant**, posé sur sa couleur secondaire.

## Typographie

Police : **Helvetica** (`BorneSans`, fichier `/fonts/Helvetica.ttf`). Chiffres en `tabular-nums`.

| Usage | Taille | Graisse | Interlettrage |
|---|---|---|---|
| Titre de page | 34 px | 800 | -0.025em |
| Titre de section | 22 px | 700 | -0.015em |
| Titre de tuile | 21 px | 700 | -0.01em |
| Libellé de ligne | 18 px | 500 | 0 |
| Valeur, statut | 16 px | 400 | 0 |
| Légende | 13 px | 500 | 0 |

## Formes et espacements

- Grille de **4 px** : 8 · 12 · 16 · 20 · 24 · 32 · 48.
- Cartes : rayon **22 px**, sans bordure ni ombre, fond `--st-card`.
- Lignes : **72 px** de haut minimum (toucher au doigt), marge 20 px, filet de séparation qui ne touche pas le bord gauche.
- Tuiles : 2 colonnes, 148 px de haut, titre en bas à gauche.
- Boutons : pilule (rayon complet), 56 px de haut. Principal = blanc sur noir. Secondaire = `--st-raised`.
- Interrupteur : 56 × 32, accent quand actif.

## Mouvement

- 150 ms, `ease-out`. Au toucher : `scale(0.98)`.
- Pas d'animation décorative, pas de rebond.

## Écriture

- Libellés de 1 à 3 mots : « Fidélité », « Prénom du client », « Imprimante ».
- Valeurs courtes : « 10 % », « Connecté », « 80 mm ».
- Pas de point final, pas de parenthèses explicatives, pas de jargon (« IP », « ID ») quand un mot simple existe.
