import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, Send, X } from 'lucide-react';

export const SUPPORT_EMAIL = 'atlas.yt.je@gmail.com';

type FeedbackCategory = 'bug' | 'suggestion' | 'missing';

interface FeedbackModalProps {
  isOpen: boolean;
  contextLabel?: string;
  onClose: () => void;
}

const CATEGORY_LABELS: Record<FeedbackCategory, { title: string; subjectTag: string; placeholder: string }> = {
  bug: {
    title: 'Report bug',
    subjectTag: 'Bug',
    placeholder: 'Describe what happened, which part of the editor you were in, and how to reproduce it...',
  },
  suggestion: {
    title: 'Suggestion',
    subjectTag: 'Suggestion',
    placeholder: 'Tell us what you would like to improve in the editor, blocks, or interface...',
  },
  missing: {
    title: 'Missing feature',
    subjectTag: 'Missing feature',
    placeholder: 'What block, feature, or tool do you feel is missing for your game...',
  },
};

export function FeedbackModal({
  isOpen,
  contextLabel,
  onClose,
}: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCopiedEmail(false);
    setCopiedReport(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const meta = CATEGORY_LABELS[category];
  const fullSubject = `[Aether · ${meta.subjectTag}] ${subject.trim() || meta.title}`;

  const contextLines = includeContext
    ? [
        '',
        '---',
        `Category: ${meta.subjectTag}`,
        contextLabel ? `Context: ${contextLabel}` : null,
        `Resolution: ${typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'N/A'}`,
      ]
        .filter((line): line is string => line !== null)
        .join('\n')
    : '';

  const fullBody = `${message.trim() || '(Write details here)'}${contextLines}`;

  const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(fullSubject)}&body=${encodeURIComponent(fullBody)}`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${encodeURIComponent(fullSubject)}&body=${encodeURIComponent(fullBody)}`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyReport = async () => {
    const text = `To: ${SUPPORT_EMAIL}\nSubject: ${fullSubject}\n\n${fullBody}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send bugs, suggestions, or ideas"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-[#171A23] border border-white/12 shadow-2xl overflow-hidden text-[#E4E6F0]"
      >
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#244075] text-[#A8C7FA] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white truncate">
                Bugs, suggestions & missing features
              </h2>
              <p className="text-[11px] text-[#9CA4BA] truncate">
                Send feedback directly to the creator's email
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#1E222E] border border-white/8">
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#9CA4BA]">
                Recipient Gmail
              </span>
              <span className="text-xs font-mono text-[#A8C7FA] select-all break-all">
                {SUPPORT_EMAIL}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyEmail()}
              className="h-8 px-3 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[11px] font-semibold text-[#DAE2F9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedEmail ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#11131A]">
            {(Object.keys(CATEGORY_LABELS) as FeedbackCategory[]).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-8 px-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[#244075] text-[#D6E3FF]'
                      : 'text-[#9CA4BA] hover:text-white hover:bg-white/5'
                  }`}
                >
                  {CATEGORY_LABELS[cat].title}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="feedback-subject" className="block text-xs font-medium text-[#CBD5E1]">
              Subject
            </label>
            <input
              id="feedback-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={`e.g. ${meta.title}...`}
              className="w-full h-9 px-3.5 rounded-xl bg-[#11131A] border border-white/10 focus:border-[#A8C7FA] text-xs text-white placeholder:text-[#6F7790] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="feedback-message" className="block text-xs font-medium text-[#CBD5E1]">
              Details
            </label>
            <textarea
              id="feedback-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={meta.placeholder}
              className="w-full p-3.5 rounded-2xl bg-[#11131A] border border-white/10 focus:border-[#A8C7FA] text-xs text-white placeholder:text-[#6F7790] focus:outline-none resize-none"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#9CA4BA] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
              className="rounded border-white/20 bg-[#11131A] accent-[#A8C7FA]"
            />
            <span>Include screen size{contextLabel ? ` and ${contextLabel}` : ''}</span>
          </label>

          <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <a
              href={gmailUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-10 px-4 rounded-full bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in Gmail</span>
            </a>

            <a
              href={mailtoUrl}
              className="h-10 px-4 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Mail app</span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="h-10 px-4 rounded-full bg-[#1E222E] hover:bg-[#262B3A] text-[#CBD5E1] hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedReport ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy text</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
