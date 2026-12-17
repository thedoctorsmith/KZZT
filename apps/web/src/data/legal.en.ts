import {
  LEGAL_PUBLISHER as P,
  SERVICE_URL,
  type LegalDocId,
  type LegalDocument,
} from './legalPublisher';

/**
 * English version of the legal documents. It is a template written for KZZT's default setup,
 * not legal advice: each instance adapts it to its own situation and law.
 */
const privacy: LegalDocument = {
  id: 'confidentialite',
  path: '/confidentialite',
  title: 'Privacy policy',
  shortTitle: 'Privacy',
  intro: [
    'This policy explains which data KZZT processes when you use the service (website and desktop app), why, for how long, who it is shared with and how to exercise your rights. KZZT sells no data, shows no ads and uses no audience measurement or tracking tools.',
  ],
  sections: [
    {
      title: 'Data controller',
      blocks: [
        `The data controller is ${P.name}${P.address ? `, ${P.address}` : ''}. For any question or to exercise your rights: ${P.email}.`,
      ],
    },
    {
      title: 'Data processed',
      blocks: [
        {
          list: [
            'Account: username and its number (#0000), e-mail address, password (never stored in plain text: only an argon2id hash is kept), avatar, creation date, date you accepted these documents, member who invited you and type of link used (friend link, server link).',
            'Security: two-factor authentication secret (encrypted), hashes of the recovery codes, "stealth" key if you set one (encrypted), active sessions (type of device, for example "Mac · Chrome", sign-in and last activity dates), hashes of the IDs of devices already used to sign in (a sign-in from an unknown device asks for a code sent by e-mail), temporary e-mail verification and password reset tokens.',
            'Content: channel messages and private messages, uploaded files (images, PDF, text), reactions, poll votes, feedback sent from the help window (with the app version, the device and the screen shown), servers created or joined, invitations.',
            'Arena: your bot (name, stats, attack, look) and its record (wins, fights), the skins you wear, and the number of wins of the day against each opponent (to limit skin unlocks).',
            'Steam, only if you link your account: Steam ID, Steam username and avatar, list of your games and the playtime of each, dates of linking and of the last copy, and your sharing choices. The game you are playing is only kept in memory, never in the database. KZZT never receives your Steam password or your Steam e-mail address.',
            'Relationships: friend requests and friendships, blocked users, server bans.',
            'Moderation: reports you send or that target you (with a copy of the reported content), account suspensions and their reason, log of administration actions, moderation log of each server (actions of the owner and admins; a deleted message only appears there through its author and channel, never its text).',
            'Technical data: your IP address is used, in memory, to limit abuse. At sign-up, it is kept for 24 hours to limit the number of accounts created from the same connection; it is not otherwise recorded by the application, but may appear in the server’s technical logs in case of an error, erased after 30 days. Your presence status (online, away…) is only kept in memory, never in the database. The date of your last visit to each channel is recorded to prepare the "While you were away" summary; it is replaced at each visit.',
          ],
        },
        'KZZT does not ask for your real name, date of birth or phone number.',
      ],
    },
    {
      title: 'Purposes and legal bases',
      blocks: [
        {
          list: [
            'Providing the service (account, messaging, voice channels, files): performance of the contract formed by the terms of use.',
            'Securing the service (CAPTCHA, anti-abuse limits including the number of sign-ups per day and per connection, refusal of disposable e-mail addresses, invitation tracking, logs, two-factor authentication, backups): legitimate interest in protecting users and the platform.',
            'Moderating (reports, bans, suspensions, keeping evidence): legitimate interest and obligations under the EU Digital Services Act (DSA).',
            'Writing to you (address verification, forgotten password, security alerts, account deletion): performance of the contract. KZZT sends no marketing e-mails.',
            'Linking your Steam account (game being played, games in common): your consent, which you withdraw by unlinking the account in your settings (Steam tab).',
            'Answering the authorities when the law requires it: legal obligation.',
          ],
        },
      ],
    },
    {
      title: 'Who can see your data',
      blocks: [
        'Other users see your username, your number, your avatar, your status and the content you post where you post it. Your e-mail address is never shown to other users. A private message is only visible to you and the person you write to.',
        'If you link Steam, your contacts (friends, members of your servers, people you message privately) see the game you are playing, and the members of your servers see the games you have in common with at least one other member, with your playtime. Both kinds of sharing are chosen before linking, off by default, and can be changed separately at any time (Steam tab of the settings).',
        'The KZZT administrators can access data when needed to run the service, handle a report or answer a legal request. Every action of the admin console is logged.',
        'Private messages are encrypted in transit, but not end to end: they are stored on the KZZT server, like channel messages.',
      ],
    },
    {
      title: 'Service providers and third parties',
      blocks: [
        `KZZT is hosted by ${P.hosting} and run by the publisher. Some features rely on providers, which only receive what they need:`,
        {
          list: [
            'Cloudflare (United States), if this instance uses it: Turnstile CAPTCHA at sign-up and on the forgotten password screen (your IP address is sent to it) and relay of voice and video calls: sound and video go through its servers, encrypted end to end between participants, without Cloudflare being able to listen to or record them. Thanks to this relay, the other participants of a call do not see your IP address.',
            'Telegram (United Arab Emirates), if this instance uses it: alerts sent to the KZZT administrator (sign-in to an administrator account with its IP address, new report with its reason and location, new feedback with its type, sign-up spike). The reported content and the text of feedback are never sent there.',
            `${P.mailProvider}: sending the service’s e-mails (address verification, forgotten password, security alerts).`,
            'Google (United States): fonts (Google Fonts) loaded by the application, and site icons in link previews.',
            'jsDelivr: programming language icons in the code blocks of messages.',
            'Steam (Valve, United States), if this instance uses it: only if you link your account. Signing in happens on the Steam website. KZZT then queries Steam with your Steam ID, every minute while you are online and sharing of the current game is on, and, only if you share your library, to copy your list of games: when linking, on request, and once a day while you are online. Game icons and your Steam avatar are loaded by the KZZT server: Steam does not see the IP address of the person displaying them.',
            'Giphy (United States), if this instance uses it: only when you search for a GIF, your search is sent to it directly.',
            'YouTube and Spotify: when a link from these services is shared, an embedded player may be shown (the YouTube player only loads if you click it). Preview images of shared links are loaded from the original site.',
          ],
        },
        'When these providers process data outside the European Union, the transfer relies on an adequacy decision of the European Commission (EU–US Data Privacy Framework) or on standard contractual clauses.',
      ],
    },
    {
      title: 'Retention periods',
      blocks: [
        {
          list: [
            'Account and content: as long as your account exists. You can delete your messages at any time; a deleted message is erased from the database, and its attached files from the server within 48 hours.',
            'Self-destructing messages: their content is only sent when opened, and each reader has their own countdown. In a private message, erased when the recipient finishes reading; in a channel, erased 24 hours after sending.',
            'Account whose address was never confirmed: deleted automatically after 24 hours. Expired tokens are erased every hour.',
            'Temporary tokens: 24 hours for address verification, 1 hour for a password reset, 15 minutes for an address change code. A session lasts 30 days without signing in again.',
            'Wins of the day against each opponent (arena): erased the next day.',
            'Steam data: until you unlink your account, which erases it at once. The game list is replaced at each copy, and erased as soon as you stop sharing it.',
            'Link previews: cached for 24 hours.',
            'Server technical logs: erased automatically after 30 days.',
            'Reports, evidence copies, administration log and server moderation logs: 1 year after the report or action is handled, unless proceedings are ongoing.',
            'Backups: [TO FILL IN: backup retention period and location]. Deleted data may remain in a backup until it is erased.',
          ],
        },
      ],
    },
    {
      title: 'Account deletion',
      blocks: [
        'You can delete your account from your settings (Account tab). This erases: your profile and avatar, the private messages you sent and received, your files, your friendships, invitations and blocks, your arena bot, your skins, your Steam data, your channel visit dates, your sessions and your two-factor authentication data. Your e-mail address is replaced with an anonymous value.',
        'Your messages posted in channels stay visible, signed "DELETED USER", so that the other members’ conversations still make sense. Servers you own pass to their oldest member. If you also want your channel messages erased, write to the contact address.',
      ],
    },
    {
      title: 'Storage on your device',
      blocks: [
        'KZZT sets two cookies, essential to signing in and its security, both unreadable by the page’s scripts (HttpOnly): a session token, valid for 30 days, and a random device ID, valid for 400 days, used only to recognize a device already used to sign in. The browser’s local storage keeps your profile, your preferences (theme, language, audio settings, panel sizes) and a copy of the latest conversations for quick display; this data is erased when you sign out, except your audio settings. No advertising or audience measurement cookie is used, so no consent is asked.',
      ],
    },
    {
      title: 'Security',
      blocks: [
        'Passwords hashed with argon2id, two-factor authentication available, sessions revoked when the password changes, permission checks on every action, code run only in your browser, in an isolated environment (never on our servers), encrypted backups. No system is infallible: if a data breach puts you at risk, you will be informed as the GDPR requires.',
      ],
    },
    {
      title: 'Your rights',
      blocks: [
        'You have the right of access, rectification, erasure, restriction, objection and portability. The export (JSON file) and deletion are available directly in your settings; your username, avatar and e-mail address can be changed in your profile. For any other request, write to ' +
          P.email +
          ': you will get an answer within one month.',
        `You can also lodge a complaint with ${P.authority}, or with the authority of your country of residence.`,
      ],
    },
    {
      title: 'Minors',
      blocks: [
        `KZZT is reserved for people of at least this age: ${P.minimumAge}. If you learn that a younger child uses KZZT, report it: their account will be deleted.`,
      ],
    },
    {
      title: 'Changes',
      blocks: [
        'If this policy changes significantly, the new version will be shown to you in the app, with its effective date, and you will have to accept it to keep using KZZT.',
      ],
    },
  ],
};

const terms: LegalDocument = {
  id: 'conditions',
  path: '/conditions',
  title: 'Terms of use',
  shortTitle: 'Terms',
  intro: [
    `These terms govern the use of KZZT (${SERVICE_URL} and desktop app), published by ${P.name}. By creating an account or continuing to use the service, you accept them, as well as the privacy policy.`,
  ],
  sections: [
    {
      title: 'The service',
      blocks: [
        'KZZT is a communication platform: servers and chat channels, private messages, voice channels, file sharing and polls. The service is free. It may change, be modified or interrupted, in particular for maintenance.',
      ],
    },
    {
      title: 'Access and account',
      blocks: [
        {
          list: [
            `Minimum age: ${P.minimumAge}. If you are a minor, make sure your parents agree.`,
            'Sign-up requires a valid e-mail address that you confirm; disposable e-mail addresses are refused. An invite link also lets you join a server directly or add a friend.',
            'To protect the service, the number of new accounts may be limited and sign-ups suspended.',
            'Your account is personal. You are responsible for keeping your password confidential and for what is done from your account; turn on two-factor authentication to protect it better.',
            'The information you provide must be accurate. A username must not impersonate someone else or be offensive.',
          ],
        },
      ],
    },
    {
      title: 'Rules of conduct',
      blocks: [
        'It is forbidden to post, send or run on KZZT:',
        {
          list: [
            'illegal content, in particular child sexual abuse material, terrorist content, or content inciting hatred, violence or discrimination;',
            'harassment, threats, intimidation, or sharing someone’s private information or intimate images without their consent;',
            'content that infringes the rights of others (copyright, trademarks, privacy);',
            'malware, phishing, scams, spam or massive automated sending;',
            'any attempt to access without permission the accounts, data or systems of KZZT or third parties, to bypass its protections or to disrupt the service.',
          ],
        },
        'Server owners and administrators can set additional rules there and remove members.',
      ],
    },
    {
      title: 'Your content',
      blocks: [
        'You remain the owner of your content and you are responsible for what you post. You grant KZZT, only for as long as needed and only to run the service, the right to store, reproduce and display it to the recipients you chose. Messages posted in a channel stay visible after your account is deleted, as explained in the privacy policy.',
      ],
    },
    {
      title: 'Reports and moderation',
      blocks: [
        `Any content or behaviour contrary to these terms or to the law can be reported with the "Report" button of a message, a private message or a profile, or by e-mail to ${P.email}, including without an account. A report must explain why the content is a problem and where it is.`,
        'Reports are examined diligently and objectively. Depending on the severity, KZZT may remove content, restrict an account, or suspend it temporarily or permanently. The person concerned is informed of the measure and its reason, unless the law or an ongoing investigation prevents it. Manifestly illegal content may be passed on to the competent authorities.',
        `You can contest a moderation decision by writing to ${P.email} within six months: your request will be reviewed by a person and you will get a reasoned answer.`,
      ],
    },
    {
      title: 'Availability and liability',
      blocks: [
        'KZZT is provided as is, with no guarantee of permanent availability or of being error-free. Keep your own copy of what matters to you (the export of your data is available in your settings).',
        'To the extent permitted by law, the publisher is not responsible for content posted by users, or for indirect damage linked to the use or unavailability of the service. This limitation does not apply in case of intentional or gross misconduct, nor to the rights the law guarantees you as a consumer.',
      ],
    },
    {
      title: 'Ending use',
      blocks: [
        'You can stop using KZZT and delete your account at any time from your settings. The publisher may suspend or delete an account that breaks these terms, as described above, or end the service by notifying users at least 30 days in advance, except in an emergency, to give them time to export their data.',
      ],
    },
    {
      title: 'Changes to the terms',
      blocks: [
        'These terms may change. If they change significantly, the new version will be shown to you in the app before it applies and you will have to accept it to continue; if you refuse it, you can delete your account.',
      ],
    },
    {
      title: 'Governing law and disputes',
      blocks: [
        `Governing law and jurisdiction: ${P.jurisdiction}. If there is a problem, first write to ${P.email} to look for an amicable solution, without prejudice to the rules that let a consumer go to the court of their place of residence and benefit from the protective provisions of the law of their country of residence.`,
      ],
    },
  ],
};

const legalNotice: LegalDocument = {
  id: 'mentions-legales',
  path: '/mentions-legales',
  title: 'Legal notice',
  shortTitle: 'Legal notice',
  sections: [
    {
      title: 'Publisher',
      blocks: [
        {
          list: [
            `Publisher and publication director: ${P.name}`,
            ...(P.address ? [`Address: ${P.address}`] : []),
            ...(P.companyNumber ? [`Company number: ${P.companyNumber}`] : []),
            `Contact: ${P.email}`,
          ],
        },
      ],
    },
    {
      title: 'Hosting',
      blocks: [`The service is hosted on a server run by the publisher, at ${P.hosting}.`],
    },
    {
      title: 'Point of contact',
      blocks: [
        `For any question, request about your data, content report or communication from the authorities (point of contact under the EU Digital Services Act): ${P.email}. Exchanges can take place in English or French.`,
      ],
    },
    {
      title: 'Intellectual property',
      blocks: [
        'The KZZT name, logo, interface and code are the property of their authors and published under the AGPL-3.0 license. Content posted by users remains the property of its authors. Fonts: Space Grotesk, Inter and JetBrains Mono (SIL Open Font License); icons: Lucide (ISC license) and Devicon (MIT license); emojis: Twemoji, © Twitter, Inc. and other contributors, under CC-BY 4.0 (creativecommons.org/licenses/by/4.0), shown with the Twemoji Color Font (SIL Open Font License).',
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS_EN: Record<LegalDocId, LegalDocument> = {
  confidentialite: privacy,
  conditions: terms,
  'mentions-legales': legalNotice,
};
