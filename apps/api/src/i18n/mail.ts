import type { SendMailOptions } from 'nodemailer';
import type { Locale } from './index.js';

/** English for the fixed French phrases of the e-mail templates (mail.service.ts). */
const PHRASES: [string, string][] = (
  [
    ['lang="fr"', 'lang="en"'],
    ['KZZT // VÉRIFICATION DE COMPTE', 'KZZT // ACCOUNT VERIFICATION'],
    ['// INITIALISATION DU NOEUD UTILISATEUR', '// USER NODE SETUP'],
    [
      "Une demande d'accès au terminal KZZT a été enregistrée avec cette adresse. Pour des raisons strictes de sécurité et de filtrage, vous devez valider votre identité avant de pouvoir rejoindre le réseau.",
      'A request to access the KZZT terminal was made with this address. For security and filtering reasons, you must confirm your identity before you can join the network.',
    ],
    ['&gt; CONFIRMER MON ADRESSE EMAIL', '&gt; CONFIRM MY E-MAIL ADDRESS'],
    [
      'Ce lien de vérification expirera automatiquement dans',
      'This verification link expires automatically in',
    ],
    [
      'Si le bouton ne fonctionne pas, copiez-collez ce lien direct :',
      'If the button does not work, copy and paste this direct link:',
    ],
    [
      'Ce message a été généré automatiquement par le protocole de sécurité KZZT.',
      'This message was generated automatically by the KZZT security protocol.',
    ],
    [
      "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email en toute sécurité.",
      'If you did not make this request, you can safely ignore this e-mail.',
    ],
    ['Confirmation de votre compte KZZT', 'Confirm your KZZT account'],
    ['Bienvenue sur KZZT.', 'Welcome to KZZT.'],
    [
      'Veuillez confirmer votre adresse email pour activer votre compte en ouvrant le lien suivant :',
      'Confirm your e-mail address to activate your account by opening this link:',
    ],
    ['Ce lien expire dans 24 heures.', 'This link expires in 24 hours.'],
    [
      "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email en toute sécurité.",
      'If you did not make this request, you can safely ignore this e-mail.',
    ],
    ['KZZT // RÉINITIALISATION DE MOT DE PASSE', 'KZZT // PASSWORD RESET'],
    ['// RÉINITIALISATION DE VOTRE MOT DE PASSE', '// RESET YOUR PASSWORD'],
    [
      "Une demande de réinitialisation de mot de passe a été initiée pour votre compte sur le réseau KZZT. Si vous êtes à l'origine de cette demande, vous pouvez définir un nouveau mot de passe sécurisé en cliquant ci-dessous :",
      'A password reset was requested for your account on the KZZT network. If it was you, you can set a new secure password by clicking below:',
    ],
    ['&gt; RÉINITIALISER MON MOT DE PASSE', '&gt; RESET MY PASSWORD'],
    ['Ce lien de réinitialisation expirera dans', 'This reset link expires in'],
    [
      "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail en toute sécurité.",
      'If you did not make this request, you can safely ignore this e-mail.',
    ],
    [
      "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
      'If you did not make this request, ignore this e-mail.',
    ],
    [
      'Votre mot de passe actuel reste intact et protégé.',
      'Your current password stays unchanged and protected.',
    ],
    ['Réinitialisation de votre mot de passe KZZT', 'Reset your KZZT password'],
    [
      'Une demande de réinitialisation de mot de passe a été initiée pour votre compte KZZT.',
      'A password reset was requested for your KZZT account.',
    ],
    [
      'Veuillez ouvrir le lien suivant pour définir un nouveau mot de passe :',
      'Open this link to set a new password:',
    ],
    ['Ce lien expire dans 1 heure.', 'This link expires in 1 hour.'],
    [
      "Cette adresse a été indiquée comme nouvelle adresse e-mail d'un compte KZZT. Pour confirmer qu'elle vous appartient et finaliser le changement, saisissez le code de vérification suivant :",
      'This address was entered as the new e-mail address of a KZZT account. To confirm it is yours and finish the change, enter this verification code:',
    ],
    [
      "Une demande de modification d'adresse e-mail a été initiée depuis votre terminal KZZT. Pour confirmer votre identité et autoriser ce changement, saisissez le code de vérification suivant :",
      'An e-mail address change was requested from your KZZT terminal. To confirm it is you and allow this change, enter this verification code:',
    ],
    [
      "L'adresse ne sera pas associée au compte sans ce code.",
      'The address will not be linked to the account without this code.',
    ],
    [
      "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.",
      'If you did not make this request, you can ignore this e-mail.',
    ],
    ['Votre adresse actuelle reste protégée.', 'Your current address stays protected.'],
    ['KZZT // CODE DE VÉRIFICATION', 'KZZT // VERIFICATION CODE'],
    ['// CODE DE VÉRIFICATION DU COMPTE', '// ACCOUNT VERIFICATION CODE'],
    ['// CODE DE VÉRIFICATION //', '// VERIFICATION CODE //'],
    ['Ce code expirera automatiquement dans', 'This code expires automatically in'],
    [
      "Ne partagez jamais ce code. L'équipe KZZT ne vous le demandera jamais.",
      'Never share this code. The KZZT team will never ask you for it.',
    ],
    ['KZZT // Le code de vérification est', 'KZZT // Your verification code is'],
    ['Ce code expire dans 15 minutes.', 'This code expires in 15 minutes.'],
    ["KZZT // MODIFICATION D'EMAIL EFFECTUÉE", 'KZZT // E-MAIL ADDRESS CHANGED'],
    ['// NOTIFICATION DE SÉCURITÉ', '// SECURITY NOTICE'],
    [
      "L'adresse e-mail associée à votre compte KZZT a été modifiée avec succès vers :",
      'The e-mail address of your KZZT account was changed to:',
    ],
    [
      "L'adresse e-mail associée à votre compte KZZT a été modifiée avec succès.",
      'The e-mail address of your KZZT account was changed.',
    ],
    ['NOUVELLE ADRESSE CONFIGURÉE :', 'NEW ADDRESS SET:'],
    [
      "Si vous êtes à l'origine de cette modification, aucune autre action n'est requise.",
      'If you made this change, nothing else is needed.',
    ],
    [
      "Si vous n'êtes pas à l'origine de cette opération, contactez immédiatement l'administrateur système pour verrouiller votre compte.",
      'If you did not do this, contact the system administrator right away to lock your account.',
    ],
    [
      'Alerte automatique générée par le protocole de sécurité KZZT.',
      'Automatic alert generated by the KZZT security protocol.',
    ],
    [
      'KZZT // Notification de sécurité : Adresse e-mail modifiée',
      'KZZT // Security notice: e-mail address changed',
    ],
    [
      "Si vous êtes bien à l'origine de ce changement, aucune action n'est requise.",
      'If you made this change, nothing is needed.',
    ],
    [
      "Si vous n'êtes pas à l'origine de cette modification, contactez immédiatement l'administrateur.",
      'If you did not make this change, contact the administrator right away.',
    ],
    ['KZZT // COMPTE SUPPRIMÉ', 'KZZT // ACCOUNT DELETED'],
    ['// COMPTE SUPPRIMÉ', '// ACCOUNT DELETED'],
    [
      'Votre compte KZZT a été supprimé. Vos messages privés, vos fichiers envoyés, vos amis et votre profil ont été effacés. Vos messages dans les salons restent visibles sous le nom « UTILISATEUR SUPPRIMÉ ».',
      'Your KZZT account was deleted. Your private messages, uploaded files, friends and profile were erased. Your channel messages stay visible under the name “DELETED USER”.',
    ],
    [
      'Les sauvegardes chiffrées du service expirent au plus tard 30 jours après cette suppression.',
      'The service’s encrypted backups expire at most 30 days after this deletion.',
    ],
    [
      "Si vous n'êtes pas à l'origine de cette opération, contactez immédiatement l'administrateur système.",
      'If you did not do this, contact the system administrator right away.',
    ],
    ['KZZT // Votre compte a été supprimé', 'KZZT // Your account was deleted'],
    ['>24 heures<', '>24 hours<'],
    ['>1 heure<', '>1 hour<'],
    ['Bonjour ', 'Hello '],
  ] as [string, string][]
).sort((a, b) => b[0].length - a[0].length);

const localize = (text: string) => PHRASES.reduce((s, [fr, en]) => s.split(fr).join(en), text);

/** The e-mail in the given language (the templates are written in French). */
export function localizeMail(options: SendMailOptions, locale: Locale): SendMailOptions {
  if (locale !== 'en') return options;
  return {
    ...options,
    ...(typeof options.subject === 'string' ? { subject: localize(options.subject) } : {}),
    ...(typeof options.text === 'string' ? { text: localize(options.text) } : {}),
    ...(typeof options.html === 'string' ? { html: localize(options.html) } : {}),
  };
}
