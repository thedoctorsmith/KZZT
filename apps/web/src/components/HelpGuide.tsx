import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  Command,
  LayoutGrid,
  MessageSquare,
  Plus,
  Settings,
  UserPlus,
  Volume2,
} from 'lucide-react';
import { shortcutHint, type ShortcutId } from '../lib/shortcuts';
import { HELP_MARKERS, helpLang } from '../lib/helpMarkers';

const KBD =
  'px-1.5 py-0.5 bg-[#171c28] border border-[#2f3b54] text-[#00f59b] rounded-xs font-mono text-[11px] font-bold';
const NUM =
  'w-5 h-5 flex items-center justify-center bg-[#00f59b] text-black font-mono text-[11px] font-bold rounded-xs';

const K = ({ id }: { id: ShortcutId }) => <kbd className={KBD}>{shortcutHint(id)}</kbd>;

type HelpId = 'reperer' | 'amis' | 'serveur' | 'vocal' | 'messages' | 'parametres' | 'raccourcis';

interface HelpTopic {
  id: HelpId;
  icon: ReactNode;
  /** Screenshots in public/help/<lang>/<name>.webp; numbered markers in lib/helpMarkers.ts.
   * width: original width in CSS px, so a cropped screenshot is not enlarged.
   * Texts (title, summary, alt per shot, steps) live in locales under help.<id>. */
  shots: { name: string; width: number }[];
}

const TOPICS: HelpTopic[] = [
  {
    id: 'reperer',
    icon: <LayoutGrid className="w-4 h-4" />,
    shots: [{ name: 'reperer', width: 1200 }],
  },
  { id: 'amis', icon: <UserPlus className="w-4 h-4" />, shots: [{ name: 'amis', width: 1200 }] },
  {
    id: 'serveur',
    icon: <Plus className="w-4 h-4" />,
    shots: [
      { name: 'serveur-creer', width: 1200 },
      { name: 'serveur-menu', width: 600 },
    ],
  },
  { id: 'vocal', icon: <Volume2 className="w-4 h-4" />, shots: [{ name: 'vocal', width: 1200 }] },
  {
    id: 'messages',
    icon: <MessageSquare className="w-4 h-4" />,
    shots: [{ name: 'messages', width: 510 }],
  },
  {
    id: 'parametres',
    icon: <Settings className="w-4 h-4" />,
    shots: [{ name: 'parametres', width: 768 }],
  },
  {
    id: 'raccourcis',
    icon: <Command className="w-4 h-4" />,
    shots: [{ name: 'raccourcis', width: 576 }],
  },
];

/** A step text where <k:shortcutId/> shows that shortcut's keys. */
function Step({ text }: { text: string }) {
  // split keeps the captured ids at odd indexes
  return text
    .split(/<k:(\w+)\/>/)
    .map((part, i) => (i % 2 ? <K key={i} id={part as ShortcutId} /> : part));
}

function Shot({ name, alt, width }: { name: string; alt: string; width: number }) {
  const { i18n } = useTranslation();
  const lang = helpLang(i18n.resolvedLanguage);
  const markers = HELP_MARKERS[lang][name] ?? [];
  return (
    <figure className="relative m-0 w-fit max-w-full">
      <img
        src={`/help/${lang}/${name}.webp`}
        alt={alt}
        style={{ maxWidth: `min(100%, ${width}px)` }}
        className="block w-auto h-auto md:max-h-[min(60dvh,520px)]"
      />
      {markers.map((m) => (
        <span
          key={m.n}
          aria-hidden="true"
          style={{ left: `${m.x}%`, top: `${m.y}%` }}
          className={`${NUM} max-sm:w-4 max-sm:h-4 max-sm:text-[9px] absolute -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_2px_#111622,0_0_14px_rgba(var(--theme-color-rgb,0,245,155),0.6)]`}
        >
          {m.n}
        </span>
      ))}
    </figure>
  );
}

/** "Aide" tab: topics, then a card with annotated screenshots (carousel) and numbered steps on the right. */
export function HelpGuide({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const { t, i18n } = useTranslation();
  const [topicId, setTopicId] = useState<string | null>(null);
  const [shotIndex, setShotIndex] = useState(0);
  const topic = TOPICS.find((x) => x.id === topicId);

  if (!topic) {
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TOPICS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTopicId(item.id);
              setShotIndex(0);
            }}
            className={`${item.id === 'raccourcis' ? 'max-md:hidden ' : ''}group flex items-center gap-3 px-3 py-2.5 text-left bg-[#1a1d29] border border-[#262a39] hover:border-[#00f59b]/50 transition cursor-pointer rounded-xs`}
          >
            <span className="w-8 h-8 flex items-center justify-center bg-[#222533] text-[#00f59b] rounded-xs shrink-0">
              {item.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-xs font-bold text-white truncate">
                {t(`help.${item.id}.title`)}
              </span>
              <span className="block font-mono text-[11px] text-[#717588] truncate">
                {t(`help.${item.id}.summary`)}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-[#555869] group-hover:text-[#00f59b] shrink-0" />
          </button>
        ))}
      </div>
    );
  }

  const shot = topic.shots[shotIndex]!;
  const alts = t(`help.${topic.id}.alts`, { returnObjects: true }) as string[];
  const steps = t(`help.${topic.id}.steps`, { returnObjects: true }) as string[];
  const shotCount = topic.shots.length;
  // Screenshot holding a step's marker (-1: none, the step always stays highlighted)
  const shotOfStep = (n: number) =>
    topic.shots.findIndex((s) =>
      HELP_MARKERS[helpLang(i18n.resolvedLanguage)][s.name]?.some((m) => m.n === n),
    );
  const navClass =
    'p-1 text-[#8e92a4] hover:text-[#00f59b] disabled:opacity-30 disabled:hover:text-[#8e92a4] transition cursor-pointer disabled:cursor-default';

  return (
    <div>
      <button
        type="button"
        onClick={() => setTopicId(null)}
        className="flex items-center gap-1 mb-3 font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" /> {t('help.allTopics')}
      </button>
      <div className="md:flex md:items-start md:gap-6">
        <div className="md:flex-1 min-w-0">
          <div className="flex items-center justify-center md:h-[min(60dvh,520px)] bg-[#0d1119] border border-[#262a39]">
            <Shot key={shot.name} {...shot} alt={alts[shotIndex] ?? ''} />
          </div>
          {shotCount > 1 && (
            <div className="mt-2 flex items-center justify-center gap-3 font-mono text-[11px] text-[#717588]">
              <button
                type="button"
                aria-label={t('help.prevShot')}
                disabled={shotIndex === 0}
                onClick={() => setShotIndex(shotIndex - 1)}
                className={navClass}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>
                {shotIndex + 1} / {shotCount}
              </span>
              <button
                type="button"
                aria-label={t('help.nextShot')}
                disabled={shotIndex === shotCount - 1}
                onClick={() => setShotIndex(shotIndex + 1)}
                className={navClass}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 md:mt-0 md:w-72 shrink-0">
          <h3 className="font-['Space_Grotesk'] text-base font-bold text-white uppercase tracking-wide mb-3">
            {t(`help.${topic.id}.title`)}
          </h3>
          <ol className="space-y-2">
            {steps.map((step, i) => {
              const owner = shotOfStep(i + 1);
              const elsewhere = owner !== -1 && owner !== shotIndex;
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={!elsewhere}
                    onClick={() => setShotIndex(owner)}
                    className={`w-full flex items-start gap-2.5 text-left font-mono text-xs leading-relaxed transition ${
                      elsewhere
                        ? 'text-[#5c6074] hover:text-[#c4c7d4] cursor-pointer'
                        : 'text-[#c4c7d4] cursor-default'
                    }`}
                  >
                    <span className={`${NUM} shrink-0 mt-px ${elsewhere ? 'opacity-40' : ''}`}>
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <Step text={step} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {topic.id === 'raccourcis' && (
            <button
              type="button"
              onClick={onShowShortcuts}
              className="mt-4 font-mono text-xs text-[#00f59b] hover:underline cursor-pointer"
            >
              {t('help.allShortcuts')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
