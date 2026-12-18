import { useEffect, useState } from "react";
import { AlertCircle, Loader2, RotateCcw, Sparkles, X } from "lucide-react";
import { useFocusCoach } from "../../hooks/useFocusCoach";
import { cn } from "../../lib/utils";
import CoachComposer from "./CoachComposer";
import CoachInterruptCard from "./CoachInterruptCard";
import CoachMessageList from "./CoachMessageList";

export interface FocusCoachPanelProps {
  className?: string;
  onPresetCreated?: () => void;
}

export default function FocusCoachPanel({
  className,
  onPresetCreated,
}: FocusCoachPanelProps) {
  const {
    messages,
    pendingInterrupt,
    isLoading,
    error,
    sendMessage,
    resume,
    resetConversation,
  } = useFocusCoach({ onPresetCreated });

  const [isErrorDismissed, setIsErrorDismissed] = useState(false);

  useEffect(() => {
    setIsErrorDismissed(false);
  }, [error]);

  const showErrorBanner = Boolean(error) && !isErrorDismissed;

  const handleSendMessage = async (text: string) => {
    setIsErrorDismissed(false);
    await sendMessage(text);
  };

  const handleResume = async (value: string | boolean) => {
    setIsErrorDismissed(false);
    await resume(value);
  };

  return (
    <section
      aria-label="FlowTime AI Focus Coach"
      className={cn(
        "glass-card flex h-[640px] max-h-[80vh] w-full flex-col overflow-hidden shadow-xl",
        className
      )}
    >
      <header className="flex items-center justify-between gap-4 border-b border-outline px-4 sm:px-6 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/25">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-headline-lg text-base sm:text-lg font-semibold text-on-surface truncate">
              AI Focus Coach
            </h2>
            <p className="text-xs text-on-surface-variant truncate">
              Verified stats insights &amp; Custom Timer preset assistant
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetConversation}
          disabled={isLoading && messages.length === 0 && !pendingInterrupt}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-outline bg-surface-container px-3 py-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Chat
        </button>
      </header>

      {showErrorBanner && error && (
        <div
          role="alert"
          className="mx-4 sm:mx-6 mt-3 flex items-start justify-between gap-3 rounded-xl border border-error/40 bg-error/10 px-3.5 py-2.5 text-xs sm:text-sm text-on-surface"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsErrorDismissed(true)}
            aria-label="Dismiss error"
            className="rounded-lg p-1 text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <CoachMessageList
        messages={messages}
        pendingInterrupt={pendingInterrupt}
        isLoading={isLoading}
        onSelectStarter={(prompt) => {
          void handleSendMessage(prompt);
        }}
      />

      {isLoading && (
        <div
          className="mx-4 sm:mx-6 mb-2.5 inline-flex items-center gap-2 text-xs font-label-sm text-on-surface-variant"
          aria-live="polite"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>Thinking...</span>
        </div>
      )}

      {pendingInterrupt && (
        <CoachInterruptCard
          interrupt={pendingInterrupt}
          isLoading={isLoading}
          onResume={handleResume}
        />
      )}

      <CoachComposer
        pendingInterrupt={pendingInterrupt}
        isLoading={isLoading}
        onSendMessage={handleSendMessage}
        onResume={handleResume}
      />
    </section>
  );
}
