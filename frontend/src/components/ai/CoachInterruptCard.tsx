import { Check, HelpCircle, Sliders, X } from "lucide-react";
import type { AICoachInterrupt } from "../../services/aiCoach";

const FIELD_DISPLAY_LABELS: Record<string, string> = {
  name: "Preset Name",
  work_duration: "Work Duration (min)",
  break_duration: "Break Duration (min)",
  total_sessions: "Total Sessions",
  timer_type: "Timer Type",
};

export interface CoachInterruptCardProps {
  interrupt: AICoachInterrupt;
  isLoading: boolean;
  onResume: (value: string | boolean) => Promise<void> | void;
}

function formatFieldLabel(field: string): string {
  return FIELD_DISPLAY_LABELS[field] ?? field;
}

export default function CoachInterruptCard({
  interrupt,
  isLoading,
  onResume,
}: CoachInterruptCardProps) {
  if (interrupt.type === "clarification") {
    const highlightedFields = [
      ...interrupt.missing_fields,
      ...interrupt.invalid_fields.filter(
        (field) => !interrupt.missing_fields.includes(field)
      ),
    ];

    return (
      <div className="mx-4 sm:mx-6 mb-3 rounded-2xl border border-primary/35 bg-primary/10 p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-primary">
            <HelpCircle className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-label-sm text-xs font-semibold uppercase tracking-wider text-primary">
                Clarification Needed
              </span>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => onResume("cancel")}
                className="text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
            </div>

            <p className="text-sm text-on-surface leading-relaxed">
              {interrupt.question}
            </p>

            {highlightedFields.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {highlightedFields.map((field) => (
                  <span
                    key={field}
                    className="rounded-lg border border-primary/30 bg-surface/60 px-2.5 py-1 text-xs font-label-sm text-on-surface"
                  >
                    {formatFieldLabel(field)}
                  </span>
                ))}
              </div>
            )}

            <p className="text-xs text-on-surface-variant">
              Reply in the input box below to continue building this custom preset.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { draft_preset: draft } = interrupt;

  return (
    <div className="mx-4 sm:mx-6 mb-3 rounded-2xl border border-secondary/40 bg-surface-container-high p-4 sm:p-5 shadow-md">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary/20 text-secondary">
          <Sliders className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-label-sm text-xs font-semibold uppercase tracking-wider text-primary">
                Confirm Custom Preset
              </span>
              <h4 className="text-base font-semibold text-on-surface mt-0.5">
                {draft.name}
              </h4>
            </div>
            <span className="rounded-full border border-outline bg-surface-container px-2.5 py-1 font-label-sm text-[11px] uppercase tracking-wide text-on-surface-variant">
              {draft.timer_type}
            </span>
          </div>

          <p className="text-sm text-on-surface-variant">{interrupt.question}</p>

          <dl className="grid grid-cols-3 gap-2.5 rounded-xl border border-outline bg-surface/60 p-3 text-center">
            <div>
              <dt className="text-[11px] font-label-sm uppercase tracking-wide text-on-surface-variant">
                Work
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-primary">
                {draft.work_duration} min
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-label-sm uppercase tracking-wide text-on-surface-variant">
                Break
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-tertiary">
                {draft.break_duration} min
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-label-sm uppercase tracking-wide text-on-surface-variant">
                Sessions
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-secondary">
                {draft.total_sessions}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onResume(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-container px-4 py-2 text-sm font-semibold text-on-primary shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check className="h-4 w-4" />
              Approve &amp; Save
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onResume(false)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container hover:bg-surface-container-high px-4 py-2 text-sm font-medium text-on-surface transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <X className="h-4 w-4" />
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
