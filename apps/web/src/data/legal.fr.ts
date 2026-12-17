import {
  LEGAL_PUBLISHER as P,
  SERVICE_URL,
  type LegalDocId,
  type LegalDocument,
} from './legalPublisher';

/** French version of the legal documents (the example KZZT ships with: adapt it to your instance). */
const privacy: LegalDocument = {
  id: 'confidentialite',
  path: '/confidentialite',
  title: 'Politique de confidentialité',
  shortTitle: 'Confidentialité',
  intro: [
    'Cette politique explique quelles données KZZT traite quand vous utilisez le service (site web et application desktop), pourquoi, combien de temps, avec qui elles sont partagées et comment exercer vos droits. KZZT ne vend aucune donnée, n’affiche aucune publicité et n’utilise aucun outil de mesure d’audience ni de pistage.',
  ],
  sections: [
    {
      title: 'Responsable du traitement',
      blocks: [
        `Le responsable du traitement est ${P.name}${P.address ? `, ${P.address}` : ''}. Pour toute question ou pour exercer vos droits : ${P.email}.`,
      ],
    },
    {
      title: 'Données traitées',
      blocks: [
        {
          list: [
            'Compte : pseudonyme et son numéro (#0000), adresse e-mail, mot de passe (jamais stocké en clair : seule une empreinte argon2id est conservée), avatar, date de création, date d’acceptation des présents documents, membre qui vous a invité et type de lien utilisé (lien d’ami, lien de serveur).',
            'Sécurité : secret de double authentification (chiffré), empreintes des codes de secours, clé « stealth » si vous en configurez une (chiffrée), sessions actives (type d’appareil, par exemple « Mac · Chrome », date de connexion et de dernière activité), empreintes des identifiants des appareils déjà utilisés pour vous connecter (une connexion depuis un appareil inconnu demande un code envoyé par e-mail), jetons temporaires de vérification d’e-mail et de réinitialisation du mot de passe.',
            'Contenus : messages de salon et messages privés, fichiers envoyés (images, PDF, textes), réactions, votes aux sondages, retours envoyés depuis l’aide (avec la version de l’app, l’appareil et l’écran affiché), serveurs créés ou rejoints, invitations.',
            'Arène : votre bot (nom, caractéristiques, attaque, apparence) et son palmarès (victoires, combats), les skins que vous portez, et le nombre de victoires du jour contre chaque adversaire (pour limiter les déblocages de skins).',
            'Steam, uniquement si vous liez votre compte : identifiant Steam, pseudonyme et avatar Steam, liste de vos jeux et temps de jeu de chacun, dates de liaison et de dernière copie, et vos choix de partage. Le jeu auquel vous jouez n’est gardé qu’en mémoire, jamais en base. KZZT ne reçoit ni votre mot de passe Steam ni votre adresse e-mail Steam.',
            'Relations : demandes d’ami et amitiés, utilisateurs bloqués, bannissements de serveur.',
            'Modération : signalements que vous envoyez ou qui vous visent (avec une copie du contenu signalé), suspensions de compte et leur motif, journal des actions de l’administration, journal de modération de chaque serveur (actions du propriétaire et des admins ; un message supprimé n’y figure que par son auteur et son salon, jamais par son texte).',
            'Données techniques : votre adresse IP sert, en mémoire, à limiter les abus. Lors d’une inscription, elle est conservée 24 heures pour limiter le nombre de comptes créés depuis une même connexion ; elle n’est pas enregistrée autrement par l’application, mais peut figurer dans les journaux techniques du serveur en cas d’erreur, effacés après 30 jours. Votre statut de présence (en ligne, absent…) n’est gardé qu’en mémoire, jamais en base. La date de votre dernière visite de chaque salon est enregistrée pour préparer le résumé « Pendant ton absence » ; elle est remplacée à chaque visite.',
          ],
        },
        'KZZT ne demande ni votre nom réel, ni votre date de naissance, ni votre numéro de téléphone.',
      ],
    },
    {
      title: 'Finalités et bases légales',
      blocks: [
        {
          list: [
            'Fournir le service (compte, messagerie, salons vocaux, fichiers) : exécution du contrat que constituent les conditions d’utilisation.',
            'Sécuriser le service (CAPTCHA, limites anti-abus dont le nombre d’inscriptions par jour et par connexion, refus des adresses e-mail jetables, suivi des invitations, journaux, double authentification, sauvegardes) : intérêt légitime à protéger les utilisateurs et la plateforme.',
            'Modérer (signalements, bannissements, suspensions, conservation des preuves) : intérêt légitime et obligations du règlement européen sur les services numériques (DSA).',
            'Vous écrire (vérification d’adresse, mot de passe oublié, alertes de sécurité, suppression de compte) : exécution du contrat. KZZT n’envoie pas d’e-mails publicitaires.',
            'Lier votre compte Steam (jeu en cours, jeux en commun) : votre consentement, que vous retirez en déliant le compte dans vos réglages (onglet Steam).',
            'Répondre aux autorités lorsque la loi l’impose : obligation légale.',
          ],
        },
      ],
    },
    {
      title: 'Qui peut voir vos données',
      blocks: [
        'Les autres utilisateurs voient votre pseudonyme, votre numéro, votre avatar, votre statut et les contenus que vous publiez là où vous les publiez. Votre adresse e-mail n’est jamais montrée aux autres utilisateurs. Un message privé n’est visible que par vous et votre correspondant.',
        'Si vous liez Steam, vos contacts (amis, membres de vos serveurs, correspondants privés) voient le jeu auquel vous jouez, et les membres de vos serveurs voient les jeux que vous avez en commun avec au moins un autre membre, avec votre temps de jeu. Ces deux partages sont au choix avant la liaison, désactivés par défaut, et se règlent séparément à tout moment (onglet Steam des réglages).',
        'L’administration de KZZT peut accéder aux données lorsque c’est nécessaire pour faire fonctionner le service, traiter un signalement ou répondre à une demande légale. Chaque action de la console d’administration est journalisée.',
        'Les messages privés sont chiffrés pendant leur transport, mais pas de bout en bout : ils sont stockés sur le serveur de KZZT, comme les messages de salon.',
      ],
    },
    {
      title: 'Prestataires et services tiers',
      blocks: [
        `KZZT est hébergé chez ${P.hosting} et géré par l’éditeur. Certaines fonctions font appel à des prestataires, qui reçoivent uniquement ce qui leur est nécessaire :`,
        {
          list: [
            'Cloudflare (États-Unis), si cette instance l’utilise : CAPTCHA Turnstile à l’inscription et au mot de passe oublié (votre adresse IP lui est transmise) et relais des appels vocaux et vidéo : le son et l’image transitent par ses serveurs, chiffrés de bout en bout entre les participants, sans pouvoir être écoutés ni enregistrés par Cloudflare. Grâce à ce relais, les autres participants d’un appel ne voient pas votre adresse IP.',
            'Telegram (Émirats arabes unis), si cette instance l’utilise : alertes envoyées à l’administrateur de KZZT (connexion à un compte administrateur avec son adresse IP, nouveau signalement avec le motif et l’endroit concerné, nouveau retour avec son type, pic d’inscriptions). Le contenu signalé et le texte des retours n’y sont jamais envoyés.',
            `${P.mailProvider} : envoi des e-mails du service (validation d’adresse, mot de passe oublié, alertes de sécurité).`,
            'Google (États-Unis) : polices de caractères (Google Fonts) chargées par l’application, et icônes des sites dans les aperçus de liens.',
            'jsDelivr : icônes de langages de programmation dans les blocs de code des messages.',
            'Steam (Valve, États-Unis), si cette instance l’utilise : uniquement si vous liez votre compte. La connexion se fait sur le site de Steam. KZZT interroge ensuite Steam avec votre identifiant Steam, toutes les minutes quand vous êtes connecté et que le partage du jeu en cours est activé, et, seulement si vous partagez votre bibliothèque, pour copier votre liste de jeux : à la liaison, à votre demande, et une fois par jour quand vous êtes connecté. Les icônes de jeux et votre avatar Steam sont chargés par le serveur de KZZT : Steam ne voit pas l’adresse IP de la personne qui les affiche.',
            'Giphy (États-Unis), si cette instance l’utilise : uniquement quand vous cherchez un GIF, votre recherche lui est envoyée directement.',
            'YouTube et Spotify : quand un lien de ces services est partagé, un lecteur intégré peut être affiché (le lecteur YouTube ne se charge que si vous cliquez dessus). Les images d’aperçu des liens partagés sont chargées depuis le site d’origine.',
          ],
        },
        'Lorsque ces prestataires traitent des données hors de l’Union européenne, le transfert repose sur une décision d’adéquation de la Commission européenne (cadre de protection des données UE–États-Unis) ou sur des clauses contractuelles types.',
      ],
    },
    {
      title: 'Durées de conservation',
      blocks: [
        {
          list: [
            'Compte et contenus : tant que votre compte existe. Vous pouvez supprimer vos messages à tout moment ; un message supprimé est effacé de la base, et ses fichiers joints du serveur dans les 48 heures.',
            'Messages auto-destructibles : leur contenu n’est transmis qu’à l’ouverture, et chaque lecteur dispose de son propre compte à rebours. En message privé, effacés à la fin de la lecture du destinataire ; dans un salon, effacés 24 heures après l’envoi.',
            'Compte dont l’adresse n’a jamais été confirmée : supprimé automatiquement après 24 heures. Les jetons expirés sont effacés toutes les heures.',
            'Jetons temporaires : 24 heures pour la vérification d’adresse, 1 heure pour la réinitialisation du mot de passe, 15 minutes pour un code de changement d’adresse. Une session dure 30 jours sans reconnexion.',
            'Victoires du jour contre chaque adversaire (arène) : effacées le lendemain.',
            'Données Steam : jusqu’à ce que vous déliiez votre compte, ce qui les efface aussitôt. La liste de jeux est remplacée à chaque copie, et effacée dès que vous coupez son partage.',
            'Aperçus de liens : gardés en cache 24 heures.',
            'Journaux techniques du serveur : effacés automatiquement après 30 jours.',
            'Signalements, copies de preuve, journal d’administration et journaux de modération des serveurs : 1 an après le traitement du signalement ou l’action, sauf procédure en cours.',
            'Sauvegardes : [À COMPLÉTER : durée de conservation et lieu des sauvegardes]. Des données supprimées peuvent subsister dans une sauvegarde jusqu’à son effacement.',
          ],
        },
      ],
    },
    {
      title: 'Suppression du compte',
      blocks: [
        'Vous pouvez supprimer votre compte depuis vos réglages (onglet Compte). Sont alors effacés : votre profil et votre avatar, vos messages privés envoyés et reçus, vos fichiers, vos amitiés, vos invitations, vos blocages, votre bot d’arène, vos skins, vos données Steam, vos dates de visite des salons, vos sessions et vos données de double authentification. Votre adresse e-mail est remplacée par une valeur anonyme.',
        'Vos messages publiés dans les salons restent visibles, signés « UTILISATEUR SUPPRIMÉ », pour ne pas rendre incompréhensibles les conversations des autres membres. Les serveurs dont vous êtes propriétaire passent à leur membre le plus ancien. Si vous souhaitez aussi l’effacement de vos messages de salon, écrivez à l’adresse de contact.',
      ],
    },
    {
      title: 'Stockage sur votre appareil',
      blocks: [
        'KZZT dépose deux cookies, indispensables à la connexion et à sa sécurité, tous deux illisibles par les scripts de la page (HttpOnly) : un jeton de session, valable 30 jours, et un identifiant aléatoire de l’appareil, valable 400 jours, qui sert seulement à reconnaître un appareil déjà utilisé pour vous connecter. Le stockage local du navigateur conserve votre profil, vos préférences (thème, réglages audio, taille des panneaux) et une copie des dernières conversations pour un affichage rapide ; ces données sont effacées à la déconnexion, sauf vos réglages audio. Aucun cookie publicitaire ou de mesure d’audience n’est utilisé : aucun consentement n’est donc demandé.',
      ],
    },
    {
      title: 'Sécurité',
      blocks: [
        'Mots de passe hachés avec argon2id, double authentification disponible, sessions révoquées au changement de mot de passe, contrôle des droits à chaque action, code exécuté uniquement dans votre navigateur, dans un environnement isolé (jamais sur nos serveurs), sauvegardes chiffrées. Aucun système n’est infaillible : en cas de violation de données présentant un risque pour vous, vous serez informé conformément au RGPD.',
      ],
    },
    {
      title: 'Vos droits',
      blocks: [
        'Vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité. L’export (fichier JSON) et la suppression sont disponibles directement dans vos réglages ; le pseudonyme, l’avatar et l’adresse e-mail se modifient dans votre profil. Pour toute autre demande, écrivez à ' +
          P.email +
          ' : une réponse vous sera apportée dans un délai d’un mois.',
        `Vous pouvez aussi introduire une réclamation auprès de ${P.authority}, ou de l’autorité de votre pays de résidence.`,
      ],
    },
    {
      title: 'Mineurs',
      blocks: [
        `KZZT est réservé aux personnes ayant au moins l’âge suivant : ${P.minimumAge}. Si vous apprenez qu’un enfant plus jeune utilise KZZT, signalez-le : son compte sera supprimé.`,
      ],
    },
    {
      title: 'Modifications',
      blocks: [
        'En cas de modification importante de cette politique, la nouvelle version vous sera présentée dans l’application, avec sa date d’entrée en vigueur, et vous devrez l’accepter pour continuer à utiliser KZZT.',
      ],
    },
  ],
};

const terms: LegalDocument = {
  id: 'conditions',
  path: '/conditions',
  title: 'Conditions d’utilisation',
  shortTitle: 'Conditions',
  intro: [
    `Ces conditions régissent l’utilisation de KZZT (${SERVICE_URL} et application desktop), édité par ${P.name}. En créant un compte ou en continuant à utiliser le service, vous les acceptez, ainsi que la politique de confidentialité.`,
  ],
  sections: [
    {
      title: 'Le service',
      blocks: [
        'KZZT est une plateforme de communication : serveurs et salons de discussion, messages privés, salons vocaux, partage de fichiers et sondages. Le service est fourni gratuitement. Il peut évoluer, être modifié ou interrompu, notamment pour maintenance.',
      ],
    },
    {
      title: 'Accès et compte',
      blocks: [
        {
          list: [
            `Âge minimum : ${P.minimumAge}. Si vous êtes mineur, assurez-vous que vos parents sont d’accord.`,
            'L’inscription est ouverte, avec une adresse e-mail valide que vous confirmez ; les adresses e-mail jetables sont refusées. Un lien d’invitation permet en plus de rejoindre directement un serveur ou d’ajouter un ami.',
            'Pour protéger le service, le nombre de nouveaux comptes peut être limité et les inscriptions suspendues.',
            'Votre compte est personnel. Vous êtes responsable de la confidentialité de votre mot de passe et de ce qui est fait depuis votre compte ; activez la double authentification pour mieux le protéger.',
            'Les informations que vous fournissez doivent être exactes. Un pseudonyme ne doit pas usurper l’identité d’une autre personne ni être injurieux.',
          ],
        },
      ],
    },
    {
      title: 'Règles de conduite',
      blocks: [
        'Il est interdit de publier, d’envoyer ou d’exécuter sur KZZT :',
        {
          list: [
            'des contenus illégaux, en particulier des contenus pédopornographiques, terroristes, incitant à la haine, à la violence ou à la discrimination ;',
            'du harcèlement, des menaces, de l’intimidation, ou la diffusion d’informations privées ou d’images intimes d’une personne sans son accord ;',
            'des contenus qui portent atteinte aux droits d’autrui (droit d’auteur, marques, vie privée) ;',
            'des logiciels malveillants, de l’hameçonnage, des arnaques, du spam ou des envois automatisés massifs ;',
            'toute tentative d’accéder sans autorisation aux comptes, aux données ou aux systèmes de KZZT ou de tiers, de contourner ses protections ou de perturber le service.',
          ],
        },
        'Les propriétaires et administrateurs d’un serveur peuvent y fixer des règles supplémentaires et en exclure des membres.',
      ],
    },
    {
      title: 'Vos contenus',
      blocks: [
        'Vous restez propriétaire de vos contenus et vous êtes responsable de ce que vous publiez. Vous accordez à KZZT, pour la seule durée nécessaire et dans le seul but de faire fonctionner le service, le droit de les stocker, de les reproduire et de les afficher aux destinataires que vous avez choisis. Les messages publiés dans un salon restent visibles après la suppression de votre compte, comme expliqué dans la politique de confidentialité.',
      ],
    },
    {
      title: 'Signalements et modération',
      blocks: [
        `Tout contenu ou comportement contraire à ces conditions ou à la loi peut être signalé avec le bouton « Signaler » d’un message, d’un message privé ou d’un profil, ou par e-mail à ${P.email}, y compris sans compte. Un signalement doit expliquer pourquoi le contenu pose problème et indiquer où il se trouve.`,
        'Les signalements sont examinés avec diligence et de manière objective. Selon la gravité, KZZT peut supprimer un contenu, restreindre un compte, le suspendre temporairement ou définitivement. La personne concernée est informée de la mesure et de son motif, sauf si la loi ou une enquête en cours s’y oppose. Les contenus manifestement illégaux peuvent être transmis aux autorités compétentes.',
        `Vous pouvez contester une décision de modération en écrivant à ${P.email} dans les six mois : votre demande sera réexaminée par une personne et une réponse motivée vous sera donnée.`,
      ],
    },
    {
      title: 'Disponibilité et responsabilité',
      blocks: [
        'KZZT est fourni tel quel, sans garantie de disponibilité permanente ni d’absence d’erreur. Conservez vous-même une copie de ce qui vous est important (l’export de vos données est disponible dans vos réglages).',
        'Dans les limites permises par la loi, l’éditeur n’est pas responsable des contenus publiés par les utilisateurs, ni des dommages indirects liés à l’utilisation ou à l’indisponibilité du service. Cette limitation ne s’applique pas en cas de faute intentionnelle ou grave, ni aux droits que la loi vous garantit en tant que consommateur.',
      ],
    },
    {
      title: 'Fin de l’utilisation',
      blocks: [
        'Vous pouvez cesser d’utiliser KZZT et supprimer votre compte à tout moment depuis vos réglages. L’éditeur peut suspendre ou supprimer un compte qui enfreint ces conditions, comme indiqué plus haut, ou mettre fin au service en prévenant les utilisateurs au moins 30 jours à l’avance, sauf urgence, pour leur laisser le temps d’exporter leurs données.',
      ],
    },
    {
      title: 'Modification des conditions',
      blocks: [
        'Ces conditions peuvent évoluer. En cas de changement important, la nouvelle version vous sera présentée dans l’application avant son application et vous devrez l’accepter pour continuer ; si vous la refusez, vous pouvez supprimer votre compte.',
      ],
    },
    {
      title: 'Droit applicable et litiges',
      blocks: [
        `Droit applicable et juridiction : ${P.jurisdiction}. En cas de difficulté, écrivez d’abord à ${P.email} pour chercher une solution amiable, sans préjudice des règles qui permettent à un consommateur de saisir le tribunal de son domicile et de bénéficier des dispositions protectrices du droit de son pays de résidence.`,
      ],
    },
  ],
};

const legalNotice: LegalDocument = {
  id: 'mentions-legales',
  path: '/mentions-legales',
  title: 'Mentions légales',
  shortTitle: 'Mentions légales',
  sections: [
    {
      title: 'Éditeur',
      blocks: [
        {
          list: [
            `Éditeur et responsable de la publication : ${P.name}`,
            ...(P.address ? [`Adresse : ${P.address}`] : []),
            ...(P.companyNumber ? [`Numéro d’entreprise : ${P.companyNumber}`] : []),
            `Contact : ${P.email}`,
          ],
        },
      ],
    },
    {
      title: 'Hébergement',
      blocks: [`Le service est hébergé sur un serveur exploité par l’éditeur, chez ${P.hosting}.`],
    },
    {
      title: 'Point de contact',
      blocks: [
        `Pour toute question, demande relative à vos données, signalement de contenu ou communication des autorités (point de contact au sens du règlement européen sur les services numériques) : ${P.email}. Les échanges peuvent se faire en français ou en anglais.`,
      ],
    },
    {
      title: 'Propriété intellectuelle',
      blocks: [
        'Le nom KZZT, son logo, son interface et son code sont la propriété de leurs auteurs et publiés sous licence AGPL-3.0. Les contenus publiés par les utilisateurs restent la propriété de leurs auteurs. Polices : Space Grotesk, Inter et JetBrains Mono (licence SIL Open Font) ; icônes : Lucide (licence ISC) et Devicon (licence MIT) ; emojis : Twemoji, © Twitter, Inc. et autres contributeurs, sous licence CC-BY 4.0 (creativecommons.org/licenses/by/4.0), affichés grâce à la police Twemoji Color Font (licence SIL Open Font).',
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS_FR: Record<LegalDocId, LegalDocument> = {
  confidentialite: privacy,
  conditions: terms,
  'mentions-legales': legalNotice,
};
