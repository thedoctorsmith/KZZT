/**
 * English versions of the messages the API sends to users, keyed by their French text
 * ({{name}} marks a value inserted in the message). Applied to responses by ./index.ts.
 */
export const EN: Record<string, string> = {
  'UTILISATEUR SUPPRIMÉ': 'DELETED USER',
  'Erreur interne du serveur. Réessaie dans un instant.':
    'Internal server error. Try again in a moment.',
  'Non authentifié (token manquant)': 'Not authenticated (missing token)',
  'Format de token invalide': 'Invalid token format',
  'Token expiré ou invalide': 'Expired or invalid token',
  'Compte utilisateur introuvable ou supprimé': 'User account not found or deleted',
  'Impossible de lister les appareils connectés.': 'Could not list the signed-in devices.',
  'Appareil introuvable.': 'Device not found.',
  'Impossible de déconnecter cet appareil.': 'Could not sign out this device.',
  'Session actuelle introuvable.': 'Current session not found.',
  'Impossible de déconnecter les autres appareils.': 'Could not sign out the other devices.',
  'Impossible d’enregistrer ce réglage.': 'Could not save this setting.',
  "Impossible de générer l'export de vos données.": 'Could not generate your data export.',
  'Mot de passe actuel requis': 'Current password required',
  'Impossible de supprimer le compte.': 'Could not delete the account.',
  'Compte Steam lié': 'Steam account linked',
  'Liaison impossible': 'Linking failed',
  'Liaison Steam indisponible.': 'Steam linking unavailable.',
  'Tu peux fermer cette page et revenir sur KZZT.': 'You can close this page and go back to KZZT.',
  'Liaison Steam impossible': 'Steam linking failed',
  'Steam ne répond pas. Réessaie plus tard.': 'Steam is not responding. Try again later.',
  'Trop d’actualisations : réessaie dans un moment.': 'Too many refreshes: try again in a moment.',
  'Adresse réseau interdite': 'Network address not allowed',
  'URL invalide': 'Invalid URL',
  'Accès à ce nom de domaine ou réseau interdit':
    'Access to this domain name or network is not allowed',
  'Délai dépassé': 'Timed out',
  'Trop de redirections': 'Too many redirects',
  'Redirection invalide': 'Invalid redirect',
  'Image trop lourde': 'Image too large',
  'Signature invalide': 'Invalid signature',
  'Image indisponible': 'Image unavailable',
  'Accès à ce nom de domaine ou réseau interdit par le protocole de sécurité.':
    'Access to this domain name or network is blocked by the security protocol.',
  'Vidéo YouTube': 'YouTube video',
  'Contenu Spotify': 'Spotify content',
  'Erreur distante HTTP {{status}}': 'Remote error HTTP {{status}}',
  "Impossible d'extraire l'aperçu du lien.": 'Could not extract the link preview.',
  "Impossible d'envoyer le signalement.": 'Could not send the report.',
  'Impossible de charger les messages': 'Could not load the messages',
  'Messages épinglés indisponibles': 'Pinned messages unavailable',
  'Résumé indisponible': 'Summary unavailable',
  'Visite non enregistrée': 'Visit not recorded',
  'Impossible de supprimer le message': 'Could not delete the message',
  "Accès restreint // Console réservée à l'administrateur du réseau KZZT.":
    'Restricted access // Console reserved for the KZZT network administrator.',
  "Activez la double authentification sur votre compte pour accéder à la console d'administration.":
    'Turn on two-factor authentication on your account to access the admin console.',
  'Retour introuvable': 'Feedback not found',
  'Utilisateur introuvable': 'User not found',
  'Erreur lors du calcul de la télémétrie': 'Could not compute the telemetry',
  'Impossible de récupérer les utilisateurs': 'Could not fetch the users',
  'Impossible de charger la fiche': 'Could not load the profile',
  "Impossible de supprimer votre propre compte d'administrateur.":
    'You cannot delete your own administrator account.',
  'Utilisateur {{username}} supprimé avec succès.': 'User {{username}} deleted.',
  'Erreur lors de la suppression': 'Could not delete',
  'Impossible de récupérer les serveurs': 'Could not fetch the servers',
  'Serveur introuvable': 'Server not found',
  'Serveur {{name}} supprimé avec succès.': 'Server {{name}} deleted.',
  'Erreur lors de la suppression du serveur': 'Could not delete the server',
  'Impossible de récupérer les salons': 'Could not fetch the channels',
  'Salon introuvable': 'Channel not found',
  'Salon #{{name}} supprimé.': 'Channel #{{name}} deleted.',
  'Tous les messages du salon #{{name}} ont été purgés.':
    'All the messages of channel #{{name}} were purged.',
  'Erreur lors de la purge': 'Could not purge',
  'Action impossible sur votre propre compte.': 'Action not possible on your own account.',
  'Utilisez vos réglages pour gérer votre propre double authentification.':
    'Use your settings to manage your own two-factor authentication.',
  'Impossible de réinitialiser la double authentification':
    'Could not reset two-factor authentication',
  'Impossible de suspendre ce compte': 'Could not suspend this account',
  'Impossible de lever la suspension': 'Could not lift the suspension',
  'Impossible de charger les signalements': 'Could not load the reports',
  'Impossible de mettre à jour le signalement': 'Could not update the report',
  'Impossible de supprimer le contenu signalé': 'Could not remove the reported content',
  '{{length}} compte(s) non vérifié(s) périmé(s) supprimé(s).':
    '{{length}} expired unverified account(s) deleted.',
  'Erreur lors du nettoyage': 'Cleanup failed',
  'Atelier sonore réservé au propriétaire de KZZT.':
    'The sound workshop is reserved for the KZZT owner.',
  'Trop de demandes : réessayez dans un moment.': 'Too many requests: try again in a moment.',
  'Impossible de créer le serveur': 'Could not create the server',
  'Erreur lors de la récupération des serveurs': 'Could not fetch the servers',
  'Impossible de modifier le serveur': 'Could not update the server',
  'Impossible de supprimer le serveur': 'Could not delete the server',
  'Impossible de quitter le serveur': 'Could not leave the server',
  'Impossible de modifier le rôle.': 'Could not change the role.',
  "Impossible d'exclure ce membre.": 'Could not kick this member.',
  'Impossible de charger le journal.': 'Could not load the log.',
  'Impossible de charger les bannissements.': 'Could not load the bans.',
  'Impossible de bannir ce membre.': 'Could not ban this member.',
  'Impossible de lever ce bannissement.': 'Could not lift this ban.',
  'Impossible de créer le salon': 'Could not create the channel',
  'Impossible de modifier le salon': 'Could not update the channel',
  'Impossible de supprimer le salon': 'Could not delete the channel',
  "Impossible de générer l'invitation": 'Could not generate the invitation',
  'Impossible de rejoindre le serveur': 'Could not join the server',
  "Impossible d'envoyer le retour.": 'Could not send the feedback.',
  'Mise à jour et optimisations des transmissions KZZT.':
    'KZZT transmission updates and optimizations.',
  'Fichier introuvable': 'File not found',
  'Aucun installeur publié pour cette plateforme': 'No installer published for this platform',
  'Quota GIPHY atteint': 'GIPHY quota reached',
  'Recherche de GIFs indisponible.': 'GIF search unavailable.',
  'Trop de recherches de GIFs : réessayez dans un moment.':
    'Too many GIF searches: try again in a moment.',
  'Quota de GIFs atteint, réessayez dans quelques minutes.':
    'GIF quota reached, try again in a few minutes.',
  'Recherche GIPHY impossible': 'GIPHY search failed',
  'GIPHY ne répond pas. Réessayez plus tard.': 'GIPHY is not responding. Try again later.',
  'Limite d’envoi de fichiers atteinte pour aujourd’hui.': 'File upload limit reached for today.',
  'Trop de fichiers envoyés : réessayez dans quelques minutes.':
    'Too many files uploaded: try again in a few minutes.',
  'Aucun fichier transmis': 'No file sent',
  'Format de fichier non autorisé ({{mimeType}}). Formats supportés : JPG, PNG, WEBP, GIF, PDF, TXT.':
    'File format not allowed ({{mimeType}}). Supported formats: JPG, PNG, WEBP, GIF, PDF, TXT.',
  'Impossible de charger les utilisateurs bloqués.': 'Could not load the blocked users.',
  'Impossible de bloquer cet utilisateur.': 'Could not block this user.',
  'Impossible de débloquer cet utilisateur.': 'Could not unblock this user.',
  'Impossible de charger la liste d’amis.': 'Could not load the friends list.',
  'Erreur lors de l’envoi de la demande.': 'Could not send the request.',
  'Impossible d’accepter la demande.': 'Could not accept the request.',
  'Relation supprimée.': 'Relationship removed.',
  'Impossible de supprimer cette relation.': 'Could not remove this relationship.',
  'Impossible d’inviter cet ami.': 'Could not invite this friend.',
  'Impossible de charger les conversations.': 'Could not load the conversations.',
  'Impossible de marquer comme lu.': 'Could not mark as read.',
  'Discussion invalide.': 'Invalid conversation.',
  'Masquage de discussion impossible': 'Could not hide the conversation',
  'Impossible de masquer la discussion.': 'Could not hide the conversation.',
  'Impossible de charger les messages privés.': 'Could not load the private messages.',
  'Discussion purgée avec succès.': 'Conversation purged.',
  'Impossible de purger la discussion.': 'Could not purge the conversation.',
  'Erreur lors de la vérification des contacts.': 'Could not check the contacts.',
  'Profil introuvable.': 'Profile not found.',
  "Impossible de générer le lien d'invitation d'ami.": 'Could not generate the friend invite link.',
  "Impossible de régénérer le lien d'invitation.": 'Could not regenerate the invite link.',
  "Impossible d'accepter cette invitation d'ami.": 'Could not accept this friend invitation.',
  "Erreur lors de l'inscription": 'Sign-up failed',
  'Adresse e-mail vérifiée avec succès ! Connexion établie.':
    'E-mail address verified! You are signed in.',
  'Impossible de vérifier ce jeton.': 'Could not verify this token.',
  "Impossible de renvoyer l'email.": 'Could not resend the e-mail.',
  'Invitation introuvable ou expirée': 'Invitation not found or expired',
  'Impossible de traiter la demande.': 'Could not process the request.',
  'Impossible de réinitialiser le mot de passe.': 'Could not reset the password.',
  'Connexion impossible pour le moment. Réessayez.': 'Sign-in not possible right now. Try again.',
  "Impossible de démarrer l'activation.": 'Could not start the setup.',
  "Impossible d'activer la double authentification.":
    'Could not turn on two-factor authentication.',
  'Impossible de désactiver la double authentification.':
    'Could not turn off two-factor authentication.',
  'Impossible de régénérer les codes de secours.': 'Could not regenerate the recovery codes.',
  'Aucun jeton de rafraîchissement trouvé': 'No refresh token found',
  'Déconnecté avec succès': 'Signed out',
  "Impossible d'enregistrer votre acceptation": 'Could not record your acceptance',
  'Impossible de mettre à jour le profil': 'Could not update the profile',
  'Impossible de modifier le mot de passe': 'Could not change the password',
  "Impossible d'envoyer le code de vérification.": 'Could not send the verification code.',
  'Code de vérification invalide.': 'Invalid verification code.',
  "Impossible d'envoyer le code à cette adresse e-mail.":
    'Could not send the code to this e-mail address.',
  "Impossible de modifier l'adresse e-mail.": 'Could not change the e-mail address.',
  'Impossible de révéler la clé furtive.': 'Could not reveal the stealth key.',
  'Impossible de configurer la clé furtive.': 'Could not set up the stealth key.',
  'Mode lent : vous pourrez écrire à nouveau dans {{retryAfter}} s.':
    'Slow mode: you can write again in {{retryAfter}} s.',
  'Accès refusé à ce canal': 'Access to this channel denied',
  'Canal introuvable': 'Channel not found',
  "Vous n'êtes pas membre de ce serveur": 'You are not a member of this server',
  "Échec de l'enregistrement du message": 'Could not save the message',
  'Auteur introuvable': 'Author not found',
  'Message introuvable': 'Message not found',
  'Permissions insuffisantes pour supprimer ce message': 'Not allowed to delete this message',
  'Le message doit contenir entre 1 et 3000 caractères.':
    'The message must be between 1 and 3000 characters.',
  'Seul l’auteur peut modifier ce message': 'Only the author can edit this message',
  'Ce type de message ne peut pas être modifié': 'This type of message cannot be edited',
  'Un message éphémère ne peut pas être épinglé': 'An ephemeral message cannot be pinned',
  'Ce salon a déjà {{MAX_PINS_PER_CHANNEL}} messages épinglés : désépingles-en un d’abord.':
    'This channel already has {{MAX_PINS_PER_CHANNEL}} pinned messages: unpin one first.',
  'Accès refusé à ce serveur': 'Access to this server denied',
  'Recherche trop longue : précise ta recherche (de:, dans:, a:).':
    'Search too long: narrow it down (from:, in:, has:).',
  'Aucun sondage sur ce message': 'No poll on this message',
  'Ce sondage est terminé': 'This poll has ended',
  'Aucune option spécifiée': 'No option given',
  'Sondage introuvable': 'Poll not found',
  '{{name}} : encore {{missing}} victoire{{v3}} d’arène.':
    '{{name}}: {{missing}} more arena win(s).',
  'Utilisateur introuvable.': 'User not found.',
  'Mot de passe du compte incorrect.': 'Wrong account password.',
  'Impossible de déchiffrer la clé furtive.': 'Could not decrypt the stealth key.',
  'La clé de déchiffrement ne peut excéder 25 caractères.':
    'The decryption key cannot be longer than 25 characters.',
  "Impossible de mettre à jour l'utilisateur.": 'Could not update the user.',
  'Clé du protocole de brouillage configurée avec succès.': 'Scrambling protocol key set up.',
  'Protocole de brouillage désactivé.': 'Scrambling protocol turned off.',
  'Journal réservé au propriétaire et aux admins du serveur.':
    "The log is reserved for the server's owner and admins.",
  'Fichier introuvable.': 'File not found.',
  "Impossible d'envoyer le code par e-mail. Vérifiez votre configuration de messagerie.":
    'Could not send the code by e-mail. Check your mail configuration.',
  'Code de vérification transmis avec succès à {{email}}.': 'Verification code sent to {{email}}.',
  'Le code de vérification doit comporter exactement 6 caractères.':
    'The verification code must be exactly 6 characters.',
  'Le code a expiré ou aucune demande n’est active. Veuillez redemander un code.':
    'The code has expired or no request is active. Ask for a new code.',
  'Trop de tentatives erronées. Veuillez générer un nouveau code de sécurité.':
    'Too many wrong attempts. Generate a new security code.',
  'Code de vérification incorrect. ({{remaining}} {{v2}})':
    'Wrong verification code. ({{remaining}} {{v2}})',
  'Code validé. Vous pouvez désormais saisir votre nouvelle adresse e-mail.':
    'Code accepted. You can now enter your new e-mail address.',
  'Veuillez fournir une adresse e-mail valide.': 'Enter a valid e-mail address.',
  'Veuillez renseigner votre mot de passe actuel pour valider cette opération.':
    'Enter your current password to confirm this operation.',
  'Session de vérification invalide ou expirée. Veuillez redemander un code.':
    'Invalid or expired verification session. Ask for a new code.',
  'La session de vérification a expiré. Veuillez redemander un code.':
    'The verification session has expired. Ask for a new code.',
  'La nouvelle adresse e-mail est identique à votre adresse actuelle.':
    'The new e-mail address is the same as your current one.',
  'Le mot de passe actuel est incorrect.': 'The current password is wrong.',
  "Impossible d'envoyer le code à cette adresse e-mail. Vérifiez-la et réessayez.":
    'Could not send the code to this e-mail address. Check it and try again.',
  'Code de vérification transmis à {{cleanEmail}}.': 'Verification code sent to {{cleanEmail}}.',
  'Le code a expiré ou aucune demande n’est active. Veuillez recommencer la procédure.':
    'The code has expired or no request is active. Start over.',
  'Trop de tentatives erronées. Veuillez recommencer la procédure.':
    'Too many wrong attempts. Start over.',
  "Impossible de mettre à jour l'adresse e-mail.": 'Could not update the e-mail address.',
  'Votre adresse e-mail a été modifiée avec succès.': 'Your e-mail address was changed.',
  'Cette adresse e-mail est déjà utilisée par un autre utilisateur.':
    'This e-mail address is already used by another user.',
  'Les conditions d’utilisation ont été mises à jour : rechargez la page pour lire la nouvelle version.':
    'The terms of use were updated: reload the page to read the new version.',
  'Format de clé furtive corrompu': 'Corrupted stealth key format',
  ' pour une durée indéterminée': ' indefinitely',
  'Votre compte est suspendu{{until}}.{{v2}}': 'Your account is suspended{{until}}.{{v2}}',
  "Code d'invitation requis pour initialiser un compte":
    'An invite code is required to create an account',
  "Ce lien d'invitation a expiré": 'This invite link has expired',
  "Ce lien d'invitation a atteint son nombre maximal d'utilisations":
    'This invite link has reached its maximum number of uses',
  "Ce lien d'invitation d'ami a expiré": 'This friend invite link has expired',
  "Ce lien d'invitation d'ami a atteint son nombre maximal d'utilisations":
    'This friend invite link has reached its maximum number of uses',
  'Ami(e) direct : @{{username}}': 'Direct friend: @{{username}}',
  "Ce lien d'invitation est invalide ou inexistant":
    'This invite link is invalid or does not exist',
  'Cet email est déjà utilisé': 'This e-mail is already used',
  "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés pour le pseudonyme":
    "Only letters, digits, '_' and '.' are allowed in the username",
  'Ce pseudonyme est déjà pris': 'This username is already taken',
  "Impossible de créer l'utilisateur": 'Could not create the user',
  'Compte initialisé avec succès. Veuillez vérifier votre adresse e-mail pour activer votre accès.':
    'Account created. Check your e-mail address to activate your access.',
  'Jeton de validation manquant': 'Verification token missing',
  'Jeton de confirmation invalide ou déjà utilisé': 'Invalid or already used confirmation token',
  'Ce lien de confirmation a expiré (validité 24h). Veuillez demander un nouvel email.':
    'This confirmation link has expired (valid 24h). Ask for a new e-mail.',
  'Si un compte non vérifié existe avec cette adresse, un nouveau lien a été envoyé.':
    'If an unverified account exists with this address, a new link was sent.',
  'Cette adresse e-mail est déjà confirmée. Vous pouvez vous connecter directement.':
    'This e-mail address is already confirmed. You can sign in directly.',
  "Impossible d'expédier l'e-mail de confirmation. Veuillez réessayer dans un instant.":
    'Could not send the confirmation e-mail. Try again in a moment.',
  'Un nouvel e-mail de confirmation vous a été envoyé.':
    'A new confirmation e-mail was sent to you.',
  'Vérification anti-robot impossible. Réessayez.': 'Anti-bot check failed. Try again.',
  'Trop de tentatives : vérification anti-robot requise.':
    'Too many attempts: anti-bot check required.',
  'Identifiants invalides': 'Invalid credentials',
  "Votre adresse e-mail n'a pas encore été confirmée. Veuillez vérifier votre boîte de réception ou vos spams.":
    'Your e-mail address has not been confirmed yet. Check your inbox or your spam folder.',
  'mot de passe': 'password',
  'NOUVELLE CONNEXION': 'NEW SIGN-IN',
  'Votre compte KZZT vient d’être ouvert sur un appareil jamais utilisé jusqu’ici : {{label}}.':
    'Your KZZT account was just opened on a device never used before: {{label}}.',
  'Si c’est vous, rien à faire. Sinon, déconnectez cet appareil dans Paramètres › Compte & Sécurité › Appareils connectés, puis changez votre mot de passe.':
    'If it was you, nothing to do. Otherwise, sign out this device in Settings › Account & Security › Signed-in devices, then change your password.',
  'Session expirée': 'Session expired',
  'Session invalide ou expirée': 'Invalid or expired session',
  'Le pseudonyme doit comporter au moins 3 caractères': 'The username needs at least 3 characters',
  'Le pseudonyme ne peut pas dépasser 32 caractères':
    'The username cannot be longer than 32 characters',
  'Avatar invalide : importez une image.': 'Invalid avatar: upload an image.',
  'Échec de la mise à jour du profil': 'Could not update the profile',
  'Ce compte utilisateur n’existe plus.': 'This user account no longer exists.',
  'Si un compte existe avec cette adresse, un lien de réinitialisation a été envoyé.':
    'If an account exists with this address, a reset link was sent.',
  'Jeton de réinitialisation manquant': 'Reset token missing',
  'Le nouveau mot de passe doit comporter au moins 8 caractères':
    'The new password needs at least 8 characters',
  'Ce lien de réinitialisation est invalide ou a déjà été utilisé.':
    'This reset link is invalid or was already used.',
  'Ce lien de réinitialisation a expiré (validité 1 heure). Veuillez renouveler votre demande.':
    'This reset link has expired (valid 1 hour). Ask again.',
  'via le lien « mot de passe oublié » reçu par e-mail. Toutes vos sessions ont été fermées.':
    'through the “forgot password” link received by e-mail. All your sessions were closed.',
  'Votre mot de passe a été mis à jour avec succès. Vous pouvez maintenant vous connecter.':
    'Your password was updated. You can now sign in.',
  'Le mot de passe doit comporter au moins 8 caractères.':
    'The password needs at least 8 characters.',
  'Le mot de passe doit contenir au minimum une minuscule, une majuscule, un chiffre et un caractère spécial.':
    'The password needs at least one lowercase letter, one uppercase letter, one digit and one special character.',
  "L'ancien mot de passe est incorrect.": 'The old password is wrong.',
  'depuis les paramètres de votre compte. Vos autres appareils ont été déconnectés.':
    'from your account settings. Your other devices were signed out.',
  'Votre mot de passe a été modifié avec succès.': 'Your password was changed.',
  'MOT DE PASSE MODIFIÉ': 'PASSWORD CHANGED',
  'Le mot de passe de votre compte KZZT vient d’être changé {{how}}':
    'The password of your KZZT account was just changed {{how}}',
  'Si ce n’est pas vous, utilisez tout de suite « Mot de passe oublié » sur l’écran de connexion pour reprendre la main, puis activez la double authentification.':
    'If it was not you, use “Forgot password” on the sign-in screen right away to take back control, then turn on two-factor authentication.',
  'Veuillez saisir un pseudonyme.': 'Enter a username.',
  'Le pseudonyme doit comporter au moins 3 caractères.':
    'The username needs at least 3 characters.',
  'Le pseudonyme ne peut pas dépasser 32 caractères.':
    'The username cannot be longer than 32 characters.',
  "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés.":
    "Only letters, digits, '_' and '.' are allowed.",
  'Ce pseudonyme est déjà pris.': 'This username is already taken.',
  'Ce pseudonyme est disponible.': 'This username is available.',
  'Utilisateur introuvable avec l\'identifiant "{{usernameOrTag}}"':
    'No user found with the ID "{{usernameOrTag}}"',
  'Vous ne pouvez pas vous ajouter vous-même en ami.': 'You cannot add yourself as a friend.',
  "Impossible d'envoyer une demande d'ami à cet utilisateur.":
    'Could not send a friend request to this user.',
  'Vous êtes déjà ami avec {{username}}.': 'You are already friends with {{username}}.',
  "Une demande d'ami est déjà en attente.": 'A friend request is already pending.',
  "Trop de demandes d'ami en attente ({{MAX_PENDING_REQUESTS}} au maximum) : attendez des réponses ou annulez-en.":
    'Too many pending friend requests ({{MAX_PENDING_REQUESTS}} maximum): wait for answers or cancel some.',
  "Demande d'ami introuvable ou déjà traitée.": 'Friend request not found or already handled.',
  'Serveur introuvable.': 'Server not found.',
  'Salon introuvable.': 'Channel not found.',
  'Cet ami est déjà membre de ce serveur.': 'This friend is already a member of this server.',
  'Un ami': 'A friend',
  Ami: 'Friend',
  'Vous ne pouvez pas vous bloquer vous-même.': 'You cannot block yourself.',
  'Utilisateur supprimé': 'Deleted user',
  'Message direct introuvable': 'Direct message not found',
  'Seul l’expéditeur peut modifier ce message': 'Only the sender can edit this message',
  'Message privé introuvable': 'Private message not found',
  'Aucun sondage sur ce message privé': 'No poll on this private message',
  "Impossible de créer l'invitation d'ami": 'Could not create the friend invitation',
  "Impossible de régénérer l'invitation d'ami": 'Could not regenerate the friend invitation',
  "Lien d'invitation d'ami introuvable ou expiré": 'Friend invite link not found or expired',
  "Ce lien d'invitation d'ami a atteint sa limite d'utilisations":
    'This friend invite link has reached its usage limit',
  "Vous ne pouvez pas accepter votre propre invitation d'ami":
    'You cannot accept your own friend invitation',
  'Vous ne pouvez pas suspendre votre propre compte.': 'You cannot suspend your own account.',
  "Un administrateur ne peut pas être suspendu : retirez-lui d'abord ce rôle.":
    'An administrator cannot be suspended: remove that role first.',
  'Compte suspendu pour une durée indéterminée.': 'Account suspended indefinitely.',
  "La double authentification n'est pas encore disponible sur ce serveur.":
    'Two-factor authentication is not available on this server yet.',
  'La double authentification est déjà activée.': 'Two-factor authentication is already on.',
  "Recommencez l'activation : aucun QR code en attente.":
    'Start the setup again: no QR code pending.',
  "Code incorrect. Vérifiez l'heure de votre téléphone et réessayez.":
    "Wrong code. Check your phone's clock and try again.",
  'DOUBLE AUTHENTIFICATION ACTIVÉE': 'TWO-FACTOR AUTHENTICATION ON',
  'La double authentification vient d’être activée sur votre compte KZZT. Un code de votre application sera désormais demandé à chaque connexion.':
    'Two-factor authentication was just turned on for your KZZT account. A code from your app will now be asked at each sign-in.',
  'Vos autres appareils ont été déconnectés.': 'Your other devices were signed out.',
  "La double authentification n'est pas activée.": 'Two-factor authentication is not on.',
  'Code de vérification ou code de secours incorrect.': 'Wrong verification code or recovery code.',
  'DOUBLE AUTHENTIFICATION DÉSACTIVÉE': 'TWO-FACTOR AUTHENTICATION OFF',
  'La double authentification vient d’être désactivée sur votre compte KZZT.':
    'Two-factor authentication was just turned off for your KZZT account.',
  'Si vous n’êtes pas à l’origine de cette action, changez immédiatement votre mot de passe et contactez l’administrateur.':
    'If you did not do this, change your password right away and contact the administrator.',
  "Code incorrect : utilisez un code de votre application d'authentification.":
    'Wrong code: use a code from your authenticator app.',
  "La double authentification n'est pas activée sur ce compte.":
    'Two-factor authentication is not on for this account.',
  'DOUBLE AUTHENTIFICATION RÉINITIALISÉE': 'TWO-FACTOR AUTHENTICATION RESET',
  'L’administrateur de KZZT a désactivé la double authentification de votre compte, à votre demande.':
    'The KZZT administrator turned off two-factor authentication on your account, as you asked.',
  'Pensez à la réactiver depuis Paramètres > Compte & Sécurité. Si vous n’avez rien demandé, contactez l’administrateur.':
    'Remember to turn it back on from Settings > Account & Security. If you did not ask for anything, contact the administrator.',
  'Trop de codes envoyés : réessayez dans 15 minutes.':
    'Too many codes sent: try again in 15 minutes.',
  'CODE DE CONNEXION : {{code}}': 'SIGN-IN CODE: {{code}}',
  'Une connexion à votre compte KZZT est demandée depuis un appareil inconnu : {{label}}. Saisissez ce code pour la valider : {{code}}':
    'Someone is asking to sign in to your KZZT account from an unknown device: {{label}}. Enter this code to approve it: {{code}}',
  'Il est valable 10 minutes. Si vous n’êtes pas à l’origine de cette demande, quelqu’un connaît votre mot de passe : changez-le dans Paramètres › Compte & Sécurité.':
    'It is valid for 10 minutes. If you did not ask for this, someone knows your password: change it in Settings › Account & Security, then turn on two-factor authentication.',
  'Délai dépassé : reconnectez-vous avec votre mot de passe.':
    'Timed out: sign in again with your password.',
  'Défi de connexion invalide.': 'Invalid sign-in challenge.',
  'Cette étape de connexion a déjà été utilisée : reconnectez-vous avec votre mot de passe.':
    'This sign-in step was already used: sign in again with your password.',
  'Trop de codes incorrects : reconnectez-vous avec votre mot de passe.':
    'Too many wrong codes: sign in again with your password.',
  'Trop de codes incorrects sur ce compte. Réessaie dans 15 minutes.':
    'Too many wrong codes on this account. Try again in 15 minutes.',
  'Code incorrect ({{remaining}} {{v2}}).': 'Wrong code ({{remaining}} {{v2}}).',
  'mot de passe + code e-mail': 'password + e-mail code',
  'mot de passe + double authentification': 'password + two-factor authentication',
  'Icône invalide : importez une image.': 'Invalid icon: upload an image.',
  'Limite atteinte : {{MAX_OWNED_SERVERS}} serveurs créés au maximum.':
    'Limit reached: {{MAX_OWNED_SERVERS}} servers created at most.',
  'Échec de la création du serveur': 'Could not create the server',
  'Accès refusé ou serveur introuvable': 'Access denied or server not found',
  'Permissions insuffisantes pour créer un canal': 'Not allowed to create a channel',
  'Limite atteinte : {{MAX_CHANNELS_PER_SERVER}} salons par serveur au maximum.':
    'Limit reached: {{MAX_CHANNELS_PER_SERVER}} channels per server at most.',
  'Impossible de créer le canal': 'Could not create the channel',
  'Seul le propriétaire du serveur peut supprimer un salon.':
    'Only the server owner can delete a channel.',
  'Canal supprimé avec succès': 'Channel deleted',
  "Échec de la création du lien d'invitation": 'Could not create the invite link',
  'Cette invitation a expiré': 'This invitation has expired',
  "Lien ou code d'invitation introuvable": 'Invite link or code not found',
  "Cette invitation a atteint son nombre maximal d'utilisations":
    'This invitation has reached its maximum number of uses',
  "Code ou lien d'invitation invalide": 'Invalid invite code or link',
  "Ce lien d'invitation n'est plus valide (limite d'utilisations atteinte)":
    'This invite link is no longer valid (usage limit reached)',
  'Vous avez été banni de ce serveur.': 'You were banned from this server.',
  'Seul le propriétaire peut modifier ce serveur': 'Only the owner can update this server',
  'Seul le propriétaire peut supprimer ce serveur': 'Only the owner can delete this server',
  'Le propriétaire ne peut pas quitter son propre serveur. Transférez la propriété ou supprimez-le.':
    'The owner cannot leave their own server. Transfer ownership or delete it.',
  'Permissions insuffisantes pour modifier ce canal': 'Not allowed to update this channel',
  'Vous ne pouvez pas vous appliquer cette action.': 'You cannot apply this action to yourself.',
  'Permissions insuffisantes pour modérer ce serveur.': 'Not allowed to moderate this server.',
  'Le propriétaire du serveur ne peut pas être modéré.': 'The server owner cannot be moderated.',
  'Seul le propriétaire peut exclure ou bannir un admin.':
    'Only the owner can kick or ban an admin.',
  'Seul le propriétaire peut modifier les rôles.': 'Only the owner can change roles.',
  'Vous ne pouvez pas modifier votre propre rôle.': 'You cannot change your own role.',
  "Ce membre n'appartient pas à ce serveur.": 'This member does not belong to this server.',
  'Steam ne répond pas ({{status}}). Réessaie plus tard.':
    'Steam is not responding ({{status}}). Try again later.',
  'Lien expiré : relance la liaison depuis KZZT.': 'Link expired: start linking again from KZZT.',
  'Connexion Steam annulée.': 'Steam sign-in canceled.',
  'Réponse Steam invalide.': 'Invalid Steam response.',
  'Steam n’a pas confirmé la connexion. Réessaie.': 'Steam did not confirm the sign-in. Try again.',
  'Ce compte Steam est déjà lié à un autre compte KZZT.':
    'This Steam account is already linked to another KZZT account.',
  'Aucun compte Steam lié.': 'No Steam account linked.',
  'Active d’abord le partage de ta bibliothèque.': 'Turn on library sharing first.',
  'Contenu du message invalide.': 'Invalid message content.',
  '[Message auto-destructible]': '[Self-destructing message]',
  'Ce nom est déjà celui d’un son intégré à KZZT.':
    'This name is already used by a sound built into KZZT.',
  'Un son porte déjà ce nom.': 'A sound already has this name.',
  '{{MAX_PROFILES}} sons au maximum : supprimez-en un avant d’en créer un autre.':
    '{{MAX_PROFILES}} sounds at most: delete one before creating another.',
  'Ce son n’existe plus.': 'This sound no longer exists.',
  'Veuillez saisir SUPPRIMER pour confirmer la suppression du compte.':
    'Type DELETE to confirm the account deletion.',
  'Ce code QR a expiré ou a déjà servi. Affichez-en un nouveau sur l’ordinateur.':
    'This QR code has expired or was already used. Show a new one on the computer.',
  'Ce code QR a déjà servi.': 'This QR code was already used.',
  'NOUVELLE CONNEXION PAR CODE QR': 'NEW SIGN-IN WITH A QR CODE',
  'Votre compte vient d’être ouvert sur : {{device}} (adresse IP {{ip}}), après approbation depuis un appareil déjà connecté.':
    'Your account was just opened on: {{device}} (IP address {{ip}}), after approval from an already signed-in device.',
  'Si ce n’est pas vous, changez votre mot de passe dans Paramètres › Compte & Sécurité et ne scannez jamais un code QR qu’on vous a envoyé.':
    'If it was not you, change your password in Settings › Account & Security and never scan a QR code someone sent you.',
  'Vous avez déjà envoyé plusieurs retours aujourd’hui. Réessayez demain.':
    'You already sent several pieces of feedback today. Try again tomorrow.',
  'Trop de signalements envoyés aujourd’hui. Réessayez demain.':
    'Too many reports sent today. Try again tomorrow.',
  'Message introuvable.': 'Message not found.',
  'Vous ne pouvez pas signaler votre propre message.': 'You cannot report your own message.',
  'Vous ne pouvez pas vous signaler vous-même.': 'You cannot report yourself.',
  'Signalement introuvable.': 'Report not found.',
  'Ce signalement ne vise pas un message : rien à supprimer.':
    'This report does not target a message: nothing to delete.',
  'Contenu supprimé par l’administration.': 'Content removed by the administrators.',
  'Vérification anti-robot requise. Veuillez compléter le contrôle de sécurité.':
    'Anti-bot check required. Complete the security check.',
  'Le contrôle anti-robot a expiré. Veuillez le refaire puis réessayer.':
    'The anti-bot check has expired. Do it again, then try again.',
  'Échec de la vérification anti-robot. Veuillez réessayer.': 'Anti-bot check failed. Try again.',
  'Vérification anti-robot momentanément indisponible. Réessayez dans un instant.':
    'Anti-bot check temporarily unavailable. Try again in a moment.',
  'Accès refusé à ce salon.': 'Access to this channel denied.',
  'Bot introuvable.': 'Bot not found.',
  'Un défi est déjà en cours dans ce salon.': 'A challenge is already running in this channel.',
  'Un combat se joue encore dans ce salon : attendez la fin.':
    'A fight is still playing in this channel: wait for the end.',
  'Les défis se lancent dans un salon textuel.': 'Challenges are started in a text channel.',
  'Défi introuvable.': 'Challenge not found.',
  'Ce défi a expiré.': 'This challenge has expired.',
  'Le combat a déjà commencé.': 'The fight has already started.',
  'Vous participez déjà.': 'You are already taking part.',
  'Le défi est complet ({{ARENA_MAX_FIGHTERS}} bots).':
    'The challenge is full ({{ARENA_MAX_FIGHTERS}} bots).',
  'Vous ne participez pas.': 'You are not taking part.',
  'L’hôte annule le défi au lieu de le quitter.':
    'The host cancels the challenge instead of leaving it.',
  'Seul l’hôte peut annuler le défi.': 'Only the host can cancel the challenge.',
  'Seul l’hôte peut lancer le combat.': 'Only the host can start the fight.',
  'Il faut au moins 2 bots.': 'At least 2 bots are needed.',
  'Ce n’est pas le moment de choisir un bonus.': 'This is not the time to pick a bonus.',
  'Bonus déjà choisi.': 'Bonus already picked.',
  'Bonus invalide.': 'Invalid bonus.',
  'Le combat n’est pas terminé.': 'The fight is not over.',
  'Seuls les participants peuvent rejouer ce combat.':
    'Only the participants can replay this fight.',
  'Le combat se joue encore : attendez la fin.': 'The fight is still playing: wait for the end.',
  'Revanche refusée : lancez un nouveau défi.': 'Rematch declined: start a new challenge.',
  'Revanche déjà acceptée : en attente des autres participants.':
    'Rematch already accepted: waiting for the other participants.',
  'Aucune revanche en attente.': 'No rematch pending.',
  'La musique est désactivée dans ce salon.': 'Music is off in this channel.',
  'État de la musique introuvable.': 'Music state not found.',
  "La file est pleine ({{MUSIC_QUEUE_LIMIT}} morceaux). Retirez-en avant d'en ajouter.":
    'The queue is full ({{MUSIC_QUEUE_LIMIT}} tracks). Remove some before adding more.',
  '« {{title}} » ajouté en fin de file.': '“{{title}}” added to the end of the queue.',
  '« {{title}} » lancé.': '“{{title}}” started.',
  'Ce morceau n’est déjà plus dans la file.': 'This track is no longer in the queue.',
  'La file est vide.': 'The queue is empty.',
  'Les inscriptions sont momentanément fermées. Réessayez plus tard.':
    'Sign-ups are temporarily closed. Try again later.',
  'Les inscriptions du jour sont complètes. Réessayez demain.':
    "Today's sign-ups are full. Try again tomorrow.",
  'Trop de comptes créés depuis cette connexion aujourd’hui. Réessayez demain.':
    'Too many accounts created from this connection today. Try again tomorrow.',
  'Les adresses e-mail jetables ne sont pas acceptées. Utilisez votre adresse habituelle.':
    'Disposable e-mail addresses are not accepted. Use your usual address.',
  'Ce membre a déjà fait entrer {{limit}} personnes ces {{windowDays}} derniers jours. Réessayez plus tard.':
    'This member has already brought in {{limit}} people over the last {{windowDays}} days. Try again later.',
  'Clé TOTP invalide': 'Invalid TOTP key',
  'Action impossible pour le moment, réessayez.': 'Action not possible right now, try again.',
  'Vous devez être connecté.': 'You must be signed in.',
  'Salon invalide.': 'Invalid channel.',
  'Doucement ! Réessayez dans quelques secondes.': 'Easy! Try again in a few seconds.',
  'Action invalide.': 'Invalid action.',
  'La transmission dépasse la limite maximale de 3000 caractères.':
    'The transmission is longer than the 3000-character limit.',
  'Vous devez être authentifié pour envoyer un message.':
    'You must be signed in to send a message.',
  'Ralentissez la cadence ! Vous envoyez des transmissions trop rapidement.':
    'Slow down! You are sending transmissions too fast.',
  'Impossible d’envoyer le message': 'Could not send the message',
  'Impossible d’enregistrer le vote': 'Could not record the vote',
  'Action non autorisée': 'Action not allowed',
  'Impossible de modifier le message': 'Could not edit the message',
  'Impossible d’épingler le message': 'Could not pin the message',
  'Authentification requise pour rejoindre le vocal': 'Sign-in required to join voice',
  'Appel terminé ou inaccessible': 'Call ended or unreachable',
  'Accès refusé à ce canal vocal': 'Access to this voice channel denied',
  'Salon inaccessible.': 'Channel unreachable.',
  'Action impossible pour le moment.': 'Action not possible right now.',
  'Session expirée.': 'Session expired.',
  'Doucement ! Trop d’actions d’affilée.': 'Easy! Too many actions in a row.',
  'Lien invalide.': 'Invalid link.',
  'Lien non reconnu : seuls les liens de vidéos YouTube sont acceptés.':
    'Link not recognized: only YouTube video links are accepted.',
  'Son auteur interdit la lecture de cette vidéo hors de YouTube. Essayez une autre version du titre.':
    'Its author does not allow this video to be played outside YouTube. Try another version of the track.',
  'Vidéo introuvable ou privée.': 'Video not found or private.',
  'Morceau invalide.': 'Invalid track.',
  'Position invalide.': 'Invalid position.',
  'Authentification requise pour envoyer un message privé':
    'Sign-in required to send a private message',
  'Impossible d’envoyer un message privé à cet utilisateur.':
    'Could not send a private message to this user.',
  'Impossible d’envoyer le message privé': 'Could not send the private message',
  'Token d’authentification invalide ou expiré': 'Invalid or expired authentication token',
  "{{label}} : cet objet n'est pas encore débloqué.": '{{label}}: this item is not unlocked yet.',
  'Couleur trop sombre : le robot ne se verrait plus.':
    'Color too dark: the robot would no longer be visible.',
  'Le nom doit faire au moins {{ARENA_BOT_NAME_MIN}} caractères.':
    'The name must be at least {{ARENA_BOT_NAME_MIN}} characters long.',
  'Le nom fait au plus {{ARENA_BOT_NAME_MAX}} caractères.':
    'The name is at most {{ARENA_BOT_NAME_MAX}} characters long.',
  'Lettres, chiffres, espaces, points, tirets et soulignés uniquement.':
    'Letters, digits, spaces, dots, dashes and underscores only.',
  'Répartissez exactement {{ARENA_FREE_POINTS}} points.':
    'Spread exactly {{ARENA_FREE_POINTS}} points.',
  'Un combat se joue entre {{ARENA_MIN_FIGHTERS}} et {{ARENA_MAX_FIGHTERS}} bots.':
    'A fight is played between {{ARENA_MIN_FIGHTERS}} and {{ARENA_MAX_FIGHTERS}} bots.',
  'Chaque bot ne peut combattre qu’une fois.': 'Each bot can only fight once.',
  'Un tournoi se joue entre 4 et {{ARENA_MAX_FIGHTERS}} bots.':
    'A tournament is played between 4 and {{ARENA_MAX_FIGHTERS}} bots.',
  'Tableau de tournoi invalide.': 'Invalid tournament bracket.',
  'Défi pas encore lancé.': 'Challenge not started yet.',
  "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés":
    "Only letters, digits, '_' and '.' are allowed",
  'Le mot de passe doit comporter au moins 8 caractères':
    'The password needs at least 8 characters',
  'Le mot de passe est trop long': 'The password is too long',
  'Vous devez accepter les conditions d’utilisation': 'You must accept the terms of use',
  'Jeton de vérification requis': 'Verification token required',
  'Jeton de réinitialisation requis': 'Reset token required',
  'Le code doit comporter exactement 6 caractères': 'The code must be exactly 6 characters',
  'Le code ne contient que des chiffres et lettres majuscules':
    'The code only contains digits and uppercase letters',
  'Le mot de passe actuel est requis.': 'The current password is required.',
  'Mot de passe requis': 'Password required',
  'Le tag doit comporter exactement 4 chiffres': 'The tag must be exactly 4 digits',
  'Le nom du serveur doit faire au moins 2 caractères':
    'The server name must be at least 2 characters long',
  'Le nom doit comporter au moins 2 caractères': 'The name needs at least 2 characters',
  'Caractères minuscules, chiffres et tirets uniquement pour les salons textuels':
    'Lowercase letters, digits and dashes only for text channels',
  'Délai invalide': 'Invalid delay',
  'Message trop long (max {{MAX_MESSAGE_LENGTH}} car.)':
    'Message too long (max {{MAX_MESSAGE_LENGTH}} char.)',
  'Cible du signalement manquante': 'Report target missing',
  'Décrivez-le en quelques mots.': 'Describe it in a few words.',
  'Le pseudo doit contenir au moins 2 caractères':
    'The username must contain at least 2 characters',
  'Le nom doit faire au moins 2 caractères': 'The name must be at least 2 characters long',
  '32 caractères au maximum': '32 characters at most',
  'tentatives restantes': 'attempts left',
  'tentative restante': 'attempt left',
  'essais restants': 'tries left',
  'essai restant': 'try left',
  " jusqu'au {{date}}": ' until {{date}}',
  ' Motif : {{reason}}': ' Reason: {{reason}}',
};
