# Père Noël secret — un tirage qui garde la surprise

Un petit générateur de Père Noël secret, sans dépendances, pour les groupes où l'organisateur joue aussi. La page tire les noms, puis scelle chaque appariement dans son propre lien ou billet privé. Elle n'affiche jamais la correspondance complète.

## Démarrage rapide

1. Ouvrez `index.html` dans un navigateur (un double-clic suffit).
2. Ajoutez au moins 3 personnes.
3. Dans **Je participe en tant que**, choisissez vous-même. Votre lien sera mis en évidence plus tard.
4. Facultatif : ajoutez des paires qui ne doivent pas se tirer (couples, colocataires, etc.).
5. Facultatif : collectez les listes d'envies. Cliquez sur **Créer les liens**, envoyez à chacun le sien, puis collez les codes reçus dans **Importer les codes**.
6. Cliquez sur **Tirer les noms**.
7. Envoyez à chacun son lien ou billet privé. N'ouvrez que votre propre lien mis en évidence.

Les règles sont appliquées automatiquement :

- Personne ne se tire lui-même.
- Pas de tirages croisés. Si Alice tire Bob, Bob ne tire pas Alice.
- Avec seulement 3 personnes, toute exclusion rend le tirage impossible. Ajoutez une quatrième personne ou retirez l'exclusion.

## Deux façons de partager

### 1. Billets privés (fonctionne hors ligne, sans hébergement)

Sur la page des résultats, cliquez sur **Télécharger tous les billets (.zip)**, décompressez l'archive et envoyez à chacun uniquement son propre fichier `.html`.

- Chaque billet est autonome et fonctionne hors ligne dans un navigateur.
- **N'envoyez pas le ZIP au groupe.** Il contient tous les billets.
- Certaines applications de messagerie gèrent mal les pièces jointes HTML. Utilisez alors les liens.

### 2. Liens privés (le plus simple pour un groupe)

Hébergez ce dossier sur un hébergeur statique, ouvrez l'URL publiée et faites le tirage dessus.

- Vercel Drop : glissez le dossier `secret-santa` sur la page, ou téléversez `secret-santa.zip`.
- [Netlify Drop](https://app.netlify.com/drop) : glissez le dossier `secret-santa` sur la page.
- GitHub Pages, Cloudflare Pages ou tout autre hébergeur HTTPS statique conviennent aussi.
- Après hébergement, refaites le tirage sur l'URL publiée. Les liens créés depuis `file://` ou `localhost` ne fonctionnent que sur votre appareil.
- Envoyez à chacun son propre lien. N'ouvrez pas celui d'une autre personne.

Aucune étape de compilation, serveur, compte ou dépendance externe n'est nécessaire.

## Listes d'envies (facultatif)

Les participants peuvent ajouter une liste d'envies avant le tirage, sans backend :

1. Cliquez sur **Créer les liens**.
2. Envoyez à chacun uniquement son propre lien. Il ouvre un court formulaire de liste d'envies.
3. Il clique sur **Créer mon code privé** et vous renvoie le code.
4. Cliquez sur **Importer les codes** et collez un ou plusieurs codes.

L'application conserve chaque liste sous forme de code scellé et n'en affiche pas le contenu. Lors du tirage, la liste est scellée dans le billet de la personne qui tire son auteur. Elle n'apparaît que lorsque cette personne ouvre son billet.

Les liens de listes d'envies ont besoin de l'URL publiée (ou des fichiers de l'application) pour fonctionner chez les autres. Comme les liens d'appariement, ceux créés sur `file://` ou `localhost` ne fonctionnent que sur votre appareil. Si quelqu'un ne souhaite pas de liste, il peut laisser le formulaire vide ; le code indique tout de même qu'il a terminé.

**Limite de confidentialité :** comme vous menez le tirage et détenez les codes, un organisateur déterminé pourrait décoder une liste. L'application empêche les gaffes accidentelles, pas un organisateur déterminé.

## Comment fonctionne la confidentialité — et ses limites

Le tirage a lieu dans votre navigateur. Chaque appariement est chiffré avec AES-GCM et conservé dans son propre lien ou billet. La page des résultats n'affiche que les liens scellés, jamais la correspondance en clair. Les listes d'envies sont conservées sous forme de codes scellés, ouvertes en mémoire au moment du tirage, puis scellées à nouveau dans le billet correspondant. L'application n'affiche pas les listes sur la page de configuration ni sur celle des résultats.

**La limite honnête :** toute personne qui ouvre le lien d'un autre peut voir son appariement. Comme vous générez les liens, vous pourriez délibérément les ouvrir tous. Il en va de même pour les codes de listes d'envies : comme vous menez le tirage et détenez les codes, un organisateur déterminé pourrait les décoder. Cet outil empêche les gaffes accidentelles, pas un organisateur déterminé. Pour un tirage que personne ne peut tricher, laissez une personne non participante le faire, ou distribuez les liens sans les regarder.

Les billets et les liens sont autonomes : une fois envoyés, ils continuent de fonctionner même si vous commencez un nouveau tirage. Traitez-les comme des enveloppes scellées.

## Fichiers

- `index.html` — l'application.
- `styles.css` — les styles.
- `app.js` — tirage, chiffrement, génération des billets et logique de l'interface.

## Compatibilité navigateur

Chrome, Edge, Firefox et Safari récents. La page a besoin de JavaScript et de Web Crypto (`crypto.subtle`), disponibles sur `file://`, `localhost` et HTTPS. Ouvrir la page en HTTP simple sur une IP du réseau local peut empêcher le tirage, car les navigateurs n'exposent pas Web Crypto dans un contexte non sécurisé.
