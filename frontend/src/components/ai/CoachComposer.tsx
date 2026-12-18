import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Send } from "lucide-react";
import type { AICoachInterrupt } from "../../services/aiCoach";

const MAX_INPUT_LENGTH = 1000;

export interface CoachComposerProps {
  pendingInterrupt: AICoachInterrupt | null;
  isLoading: boolean;
  onSendMessage: (text: string) => Promise<void> | void;
  onResume: (value: string | boolean) => Promise<void> | void;
}

export default function CoachComposer({
  pendingInterrupt,
  isLoading,
  onSendMessage,
  onResume,
}: CoachComposerProps) {
  const [input, setInput] = useState("");

  const isAwaitingApproval = pendingInterrupt?.type === "preset_approval";
  const isClarifying = pendingInterrupt?.type === "clarification";
  const isDisabled = isLoading || isAwaitingApproval;
  const trimmed = input.trim();

  const submitCurrentInput = () => {
    if (isDisabled || !trimmed) {
      return;
    }

    const valueToSend = trimmed;
    setInput("");

    if (isClarifying) {
      void onResume(valueToSend);
    } else {
      void onSendMessage(valueToSend);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitCurrentInput();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submitCurrentInput();
    }
  };

  const placeholder = isAwaitingApproval
    ? "Use Approve & Save or Cancel above to continue..."
    : isClarifying
      ? "Enter the missing preset details (e.g., 10 min break, 4 sessions)..."
      : "Ask about your focus stats, presets, or custom sessions...";

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-outline bg-surface-container-low p-3 sm:p-4"
    >
      <div className="flex items-end gap-2.5">
        <label htmlFor="focus-coach-input" className="sr-only">
          Message Focus Coach
        </label>
        <textarea
          id="focus-coach-input"
          rows={2}
          maxLength={MAX_INPUT_LENGTH}
          value={input}
          disabled={isDisabled}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="flex-1 resize-none rounded-xl border border-outline bg-surface/80 px-3.5 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
        />

        <button
          type="submit"
          disabled={isDisabled || !trimmed}
          aria-label={isClarifying ? "Send clarification" : "Send message"}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl primary-gradient px-4 text-sm font-semibold text-on-primary shadow-sm hover:opacity-95 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">
            {isClarifying ? "Reply" : "Send"}
          </span>
        </button>
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-on-surface-variant font-label-sm">
        <span>
          {isAwaitingApproval
            ? "Awaiting preset confirmation"
            : "Press Enter to send, Shift+Enter for a new line"}
        </span>
        {input.length > 800 && (
          <span>
            {input.length}/{MAX_INPUT_LENGTH}
          </span>
        )}
      </div>
    </form>
  );
}
