import { useEffect, useRef } from "react";
import { Bot, Sparkles, User } from "lucide-react";
import type { AICoachInterrupt } from "../../services/aiCoach";
import type { FocusCoachMessage } from "../../hooks/useFocusCoach";
import { cn } from "../../lib/utils";

const STARTER_PROMPTS = [
  "What upcoming tasks do I have?",
  "What did I complete this week?",
  "How were my focus stats over the last 7 days?",
  "List my saved presets",
] as const;

export interface CoachMessageListProps {
  messages: FocusCoachMessage[];
  pendingInterrupt: AICoachInterrupt | null;
  isLoading: boolean;
  onSelectStarter: (prompt: string) => void;
}

function formatMessageTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderInlineText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-on-surface">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function CoachFormattedText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={index} className="h-1.5" aria-hidden="true" />;
        }

        const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
        if (headingMatch) {
          return (
            <p key={index} className="font-semibold text-on-surface pt-1">
              {renderInlineText(headingMatch[1])}
            </p>
          );
        }

        if (
          trimmed.startsWith("- ") ||
          trimmed.startsWith("* ") ||
          trimmed.startsWith("• ")
        ) {
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span className="whitespace-pre-wrap">
                {renderInlineText(trimmed.slice(2))}
              </span>
            </div>
          );
        }

        const numberedMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
        if (numberedMatch) {
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="font-label-sm text-xs font-semibold text-primary mt-0.5 shrink-0">
                {numberedMatch[1]}
              </span>
              <span className="whitespace-pre-wrap">
                {renderInlineText(numberedMatch[2])}
              </span>
            </div>
          );
        }

        return (
          <p key={index} className="whitespace-pre-wrap">
            {renderInlineText(line)}
          </p>
        );
      })}
    </div>
  );
}

export default function CoachMessageList({
  messages,
  pendingInterrupt,
  isLoading,
  onSelectStarter,
}: CoachMessageListProps) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pendingInterrupt, isLoading]);

  if (messages.length === 0 && !pendingInterrupt && !isLoading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary border border-primary/25">
          <Sparkles className="h-6 w-6" />
        </div>
        <h3 className="font-headline-lg text-lg font-semibold text-on-surface mb-2">
          Ask your Focus Coach
        </h3>
        <p className="max-w-md text-sm text-on-surface-variant mb-6">
          Check upcoming and completed tasks, review focus stats, or design a
          new Custom Timer preset with step-by-step confirmation.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-xl">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isLoading}
              onClick={() => onSelectStarter(prompt)}
              className="rounded-full border border-outline bg-surface-container px-4 py-2 text-xs sm:text-sm font-medium text-on-surface hover:border-primary/50 hover:bg-surface-container-high transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4"
      aria-live="polite"
    >
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        const timeLabel = formatMessageTime(msg.timestamp);

        return (
          <div
            key={msg.id}
            className={cn(
              "flex items-end gap-3",
              isUser ? "justify-end" : "justify-start"
            )}
          >
            {!isUser && (
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/25"
                aria-hidden="true"
              >
                <Bot className="h-4 w-4" />
              </div>
            )}

            <div
              className={cn(
                "max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 shadow-sm",
                isUser
                  ? "primary-gradient text-on-primary rounded-br-sm"
                  : "bg-surface-container border border-outline text-on-surface rounded-bl-sm"
              )}
            >
              {isUser ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                  {msg.content}
                </p>
              ) : (
                <CoachFormattedText text={msg.content} />
              )}

              {timeLabel && (
                <span
                  className={cn(
                    "mt-1.5 block text-[11px] font-label-sm",
                    isUser ? "text-white/75 text-right" : "text-on-surface-variant"
                  )}
                >
                  {timeLabel}
                </span>
              )}
            </div>

            {isUser && (
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-on-surface-variant border border-outline"
                aria-hidden="true"
              >
                <User className="h-4 w-4" />
              </div>
            )}
          </div>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}
