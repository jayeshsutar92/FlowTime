import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Edit2,
  Loader2,
  Play,
  Plus,
  SkipForward,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import api from "../services/api";
import {
  createPlan,
  deletePlan,
  getPlanErrorMessage,
  getPlans,
  type PlannedSession,
  type PlannedSessionStatus,
  updatePlan,
} from "../services/plans";
import { cn } from "../lib/utils";

interface PresetOption {
  id: number;
  name: string;
  work_duration: number;
  short_break: number;
  long_break: number;
}

function formatLocalYMD(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDaysYMD(baseDate: Date, offset: number): string {
  const copy = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + offset
  );
  return formatLocalYMD(copy);
}

function parseYMD(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatReadableDate(ymd: string, todayYMD: string, tomorrowYMD: string): string {
  if (ymd === todayYMD) return "Today";
  if (ymd === tomorrowYMD) return "Tomorrow";
  return parseYMD(ymd).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function Planner() {
  const navigate = useNavigate();
  const todayDate = useMemo(() => new Date(), []);
  const todayYMD = useMemo(() => formatLocalYMD(todayDate), [todayDate]);
  const tomorrowYMD = useMemo(() => addDaysYMD(todayDate, 1), [todayDate]);

  const weekStrip = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const ymd = addDaysYMD(todayDate, index);
        const dt = parseYMD(ymd);
        return {
          ymd,
          label:
            index === 0
              ? "Today"
              : index === 1
                ? "Tomorrow"
                : dt.toLocaleDateString(undefined, { weekday: "short" }),
          dayNum: dt.getDate(),
          monthShort: dt.toLocaleDateString(undefined, { month: "short" }),
        };
      }),
    [todayDate]
  );

  const [selectedDate, setSelectedDate] = useState<string>(todayYMD);
  const [dayPlans, setDayPlans] = useState<PlannedSession[]>([]);
  const [upcomingPlans, setUpcomingPlans] = useState<PlannedSession[]>([]);
  const [presets, setPresets] = useState<PresetOption[]>([]);

  const [isLoadingDay, setIsLoadingDay] = useState<boolean>(true);
  const [isLoadingUpcoming, setIsLoadingUpcoming] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [title, setTitle] = useState("");
  const [workDuration, setWorkDuration] = useState(50);
  const [breakDuration, setBreakDuration] = useState(10);
  const [totalSessions, setTotalSessions] = useState(4);
  const [notes, setNotes] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");

  // Edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState(todayYMD);
  const [editWork, setEditWork] = useState(25);
  const [editBreak, setEditBreak] = useState(5);
  const [editSessions, setEditSessions] = useState(4);
  const [editNotes, setEditNotes] = useState("");

  const fetchDayPlans = useCallback(async (targetDate: string) => {
    setIsLoadingDay(true);
    try {
      const list = await getPlans({ date: targetDate });
      setDayPlans(list);
    } catch (err: unknown) {
      setError(getPlanErrorMessage(err));
    } finally {
      setIsLoadingDay(false);
    }
  }, []);

  const fetchUpcomingPlans = useCallback(async () => {
    setIsLoadingUpcoming(true);
    try {
      const list = await getPlans({ start_date: tomorrowYMD });
      setUpcomingPlans(list);
    } catch (err: unknown) {
      setError(getPlanErrorMessage(err));
    } finally {
      setIsLoadingUpcoming(false);
    }
  }, [tomorrowYMD]);

  useEffect(() => {
    void fetchDayPlans(selectedDate);
  }, [selectedDate, fetchDayPlans]);

  useEffect(() => {
    void fetchUpcomingPlans();
    api
      .get<{ data?: PresetOption[] }>("/presets/")
      .then((res) => {
        if (Array.isArray(res.data?.data)) {
          setPresets(res.data.data);
        }
      })
      .catch(() => {
        // Presets are optional helpers; planner still functions normally.
      });
  }, [fetchUpcomingPlans]);

  const refreshAllPlans = async () => {
    await Promise.all([fetchDayPlans(selectedDate), fetchUpcomingPlans()]);
  };

  const handleApplyPreset = (presetIdValue: string) => {
    setSelectedPresetId(presetIdValue);
    if (!presetIdValue) return;
    const found = presets.find((item) => item.id === Number(presetIdValue));
    if (!found) return;
    if (!title.trim()) {
      setTitle(found.name);
    }
    setWorkDuration(found.work_duration);
    setBreakDuration(found.short_break);
  };

  const handleCreatePlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Please enter a title for your planned focus session.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await createPlan({
        planned_date: selectedDate,
        title: trimmedTitle,
        work_duration: workDuration,
        break_duration: breakDuration,
        total_sessions: totalSessions,
        timer_type: "custom",
        notes: notes.trim(),
        preset: selectedPresetId ? Number(selectedPresetId) : null,
      });
      setTitle("");
      setNotes("");
      setSelectedPresetId("");
      await refreshAllPlans();
    } catch (err: unknown) {
      setError(getPlanErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const beginEdit = (plan: PlannedSession) => {
    setEditingId(plan.id);
    setEditTitle(plan.title);
    setEditDate(plan.planned_date);
    setEditWork(plan.work_duration);
    setEditBreak(plan.break_duration);
    setEditSessions(plan.total_sessions);
    setEditNotes(plan.notes || "");
    setError(null);
  };

  const handleSaveEdit = async (id: number) => {
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setError("Plan title cannot be empty.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await updatePlan(id, {
        title: trimmedTitle,
        planned_date: editDate,
        work_duration: editWork,
        break_duration: editBreak,
        total_sessions: editSessions,
        notes: editNotes.trim(),
        timer_type: "custom",
      });
      setEditingId(null);
      await refreshAllPlans();
    } catch (err: unknown) {
      setError(getPlanErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusChange = async (
    plan: PlannedSession,
    nextStatus: PlannedSessionStatus
  ) => {
    setError(null);
    try {
      await updatePlan(plan.id, { status: nextStatus });
      await refreshAllPlans();
    } catch (err: unknown) {
      setError(getPlanErrorMessage(err));
    }
  };

  const handleDeletePlan = async (id: number) => {
    setError(null);
    try {
      await deletePlan(id);
      if (editingId === id) {
        setEditingId(null);
      }
      await refreshAllPlans();
    } catch (err: unknown) {
      setError(getPlanErrorMessage(err));
    }
  };

  const handleStartPlannedSession = (plan: PlannedSession) => {
    navigate("/timer/custom", {
      state: {
        plannedSession: {
          planId: plan.id,
          title: plan.title,
          work_duration: plan.work_duration,
          break_duration: plan.break_duration,
          total_sessions: plan.total_sessions,
        },
      },
    });
  };

  return (
    <main className="pt-24 pb-24 px-4 md:px-margin-desktop max-w-container-max mx-auto w-full space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <header>
          <h1 className="font-headline-lg text-headline-lg md:text-display-xl md:font-display-xl text-on-surface tracking-tight">
            Session Planner
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant max-w-2xl">
            Schedule Custom Timer focus blocks for today or upcoming dates while
            keeping your fixed 25/5/4 Default Timer untouched.
          </p>
        </header>

        <div className="flex items-center gap-2.5">
          <label
            htmlFor="planner-date-picker"
            className="text-xs font-label-sm uppercase tracking-wider text-on-surface-variant"
          >
            Jump to date
          </label>
          <input
            id="planner-date-picker"
            type="date"
            min={todayYMD}
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="rounded-xl border border-outline bg-surface-container px-3 py-2 text-xs sm:text-sm text-on-surface focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {/* 7-Day Date Strip */}
      <div className="grid grid-cols-7 gap-2">
        {weekStrip.map((day) => {
          const isSelected = selectedDate === day.ymd;
          return (
            <button
              key={day.ymd}
              type="button"
              onClick={() => setSelectedDate(day.ymd)}
              className={cn(
                "rounded-2xl border px-2 py-3 text-center transition-all",
                isSelected
                  ? "border-primary bg-primary/15 text-on-surface shadow-sm"
                  : "border-outline bg-surface-container text-on-surface-variant hover:border-primary/40 hover:text-on-surface"
              )}
            >
              <span className="block text-[10px] sm:text-xs font-label-sm uppercase tracking-wider">
                {day.label}
              </span>
              <span className="mt-1 block text-base sm:text-lg font-bold text-on-surface">
                {day.dayNum}
              </span>
              <span className="block text-[10px] text-on-surface-variant">
                {day.monthShort}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-sm text-on-surface"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="rounded-lg p-1 text-on-surface-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6">
        {/* Left: Selected Date Form + Plans */}
        <section className="glass-card p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline pb-4">
            <div className="flex items-center gap-2.5">
              <CalendarDays className="h-5 w-5 text-primary" />
              <h2 className="font-headline-lg text-lg font-semibold text-on-surface">
                Plans for {formatReadableDate(selectedDate, todayYMD, tomorrowYMD)}
              </h2>
            </div>
            <span className="rounded-full border border-outline bg-surface-container px-3 py-1 text-xs font-label-sm text-on-surface-variant">
              {selectedDate}
            </span>
          </div>

          <form
            onSubmit={handleCreatePlan}
            className="rounded-2xl border border-outline bg-surface-container-low p-4 space-y-4"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 space-y-1.5">
                <label
                  htmlFor="plan-title"
                  className="text-[11px] font-label-sm uppercase tracking-wider text-on-surface-variant"
                >
                  Session Title
                </label>
                <input
                  id="plan-title"
                  type="text"
                  maxLength={150}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., System Design Deep Work"
                  className="w-full rounded-xl border border-outline bg-surface/70 px-3.5 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                  required
                />
              </div>

              {presets.length > 0 && (
                <div className="sm:w-52 space-y-1.5">
                  <label
                    htmlFor="plan-preset"
                    className="text-[11px] font-label-sm uppercase tracking-wider text-on-surface-variant"
                  >
                    Apply Preset (Optional)
                  </label>
                  <select
                    id="plan-preset"
                    value={selectedPresetId}
                    onChange={(e) => handleApplyPreset(e.target.value)}
                    className="w-full rounded-xl border border-outline bg-surface/90 px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="">Custom durations</option>
                    {presets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({preset.work_duration}m / {preset.short_break}m)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="plan-work"
                  className="text-[11px] font-label-sm uppercase tracking-wider text-on-surface-variant"
                >
                  Work (min)
                </label>
                <input
                  id="plan-work"
                  type="number"
                  min={1}
                  max={240}
                  value={workDuration}
                  onChange={(e) => setWorkDuration(Number(e.target.value))}
                  className="w-full rounded-xl border border-outline bg-surface/70 px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="plan-break"
                  className="text-[11px] font-label-sm uppercase tracking-wider text-on-surface-variant"
                >
                  Break (min)
                </label>
                <input
                  id="plan-break"
                  type="number"
                  min={1}
                  max={120}
                  value={breakDuration}
                  onChange={(e) => setBreakDuration(Number(e.target.value))}
                  className="w-full rounded-xl border border-outline bg-surface/70 px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="plan-sessions"
                  className="text-[11px] font-label-sm uppercase tracking-wider text-on-surface-variant"
                >
                  Sessions
                </label>
                <input
                  id="plan-sessions"
                  type="number"
                  min={1}
                  max={20}
                  value={totalSessions}
                  onChange={(e) => setTotalSessions(Number(e.target.value))}
                  className="w-full rounded-xl border border-outline bg-surface/70 px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
              <input
                type="text"
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional intention or notes..."
                className="flex-1 rounded-xl border border-outline bg-surface/70 px-3.5 py-2 text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSubmitting || !title.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl primary-gradient px-4 py-2.5 text-sm font-semibold text-on-primary shadow-sm hover:opacity-95 transition-opacity disabled:opacity-45"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Schedule Plan
              </button>
            </div>
          </form>

          {isLoadingDay ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-on-surface-variant">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Loading planned sessions...</span>
            </div>
          ) : dayPlans.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-outline px-6 py-10 text-center">
              <Sliders className="mx-auto mb-3 h-7 w-7 text-on-surface-variant/50" />
              <p className="text-sm font-medium text-on-surface">
                No sessions scheduled for{" "}
                {formatReadableDate(selectedDate, todayYMD, tomorrowYMD)}.
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                Add a Custom Timer plan above or pick another date.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {dayPlans.map((plan) => {
                const isEditing = editingId === plan.id;
                const isTodayPlan = plan.planned_date === todayYMD;
                const canLaunch = isTodayPlan && plan.status !== "skipped";

                return (
                  <div
                    key={plan.id}
                    className={cn(
                      "rounded-2xl border p-4 transition-colors",
                      plan.status === "completed"
                        ? "border-outline-variant bg-surface-container-low opacity-80"
                        : "border-outline bg-surface-container"
                    )}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5">
                          <input
                            type="text"
                            maxLength={150}
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="rounded-xl border border-outline bg-surface/80 px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                          />
                          <input
                            type="date"
                            min={todayYMD}
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="rounded-xl border border-outline bg-surface/80 px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2.5">
                          <input
                            type="number"
                            min={1}
                            max={240}
                            value={editWork}
                            onChange={(e) => setEditWork(Number(e.target.value))}
                            aria-label="Edit work duration"
                            className="rounded-xl border border-outline bg-surface/80 px-3 py-1.5 text-sm text-on-surface"
                          />
                          <input
                            type="number"
                            min={1}
                            max={120}
                            value={editBreak}
                            onChange={(e) => setEditBreak(Number(e.target.value))}
                            aria-label="Edit break duration"
                            className="rounded-xl border border-outline bg-surface/80 px-3 py-1.5 text-sm text-on-surface"
                          />
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={editSessions}
                            onChange={(e) => setEditSessions(Number(e.target.value))}
                            aria-label="Edit total sessions"
                            className="rounded-xl border border-outline bg-surface/80 px-3 py-1.5 text-sm text-on-surface"
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={1000}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Notes..."
                          className="w-full rounded-xl border border-outline bg-surface/80 px-3 py-1.5 text-xs text-on-surface"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-xl border border-outline px-3 py-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => void handleSaveEdit(plan.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3
                              className={cn(
                                "text-sm sm:text-base font-semibold text-on-surface",
                                plan.status === "completed" && "line-through text-on-surface-variant"
                              )}
                            >
                              {plan.title}
                            </h3>
                            <span className="rounded-full border border-outline bg-surface/60 px-2 py-0.5 text-[10px] font-label-sm uppercase tracking-wider text-on-surface-variant">
                              {plan.status}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-on-surface-variant font-label-sm">
                            <span className="inline-flex items-center gap-1 text-primary">
                              <Clock className="h-3.5 w-3.5" />
                              {plan.work_duration}m work
                            </span>
                            <span className="text-tertiary">
                              {plan.break_duration}m break
                            </span>
                            <span className="text-secondary">
                              {plan.total_sessions} sessions
                            </span>
                          </div>
                          {plan.notes && (
                            <p className="text-xs text-on-surface-variant break-words pt-0.5">
                              {plan.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {canLaunch && (
                            <button
                              type="button"
                              onClick={() => handleStartPlannedSession(plan)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-container px-3 py-1.5 text-xs font-semibold text-on-primary shadow-sm transition-colors"
                            >
                              <Play className="h-3.5 w-3.5" />
                              Start Session
                            </button>
                          )}

                          {plan.status !== "completed" && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(plan, "completed")}
                              title="Mark completed"
                              className="rounded-xl border border-outline p-1.5 text-on-surface-variant hover:text-green-400 hover:border-green-500/40 transition-colors"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          {plan.status === "planned" && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(plan, "skipped")}
                              title="Mark skipped"
                              className="rounded-xl border border-outline p-1.5 text-on-surface-variant hover:text-on-surface transition-colors"
                            >
                              <SkipForward className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => beginEdit(plan)}
                            aria-label={`Edit ${plan.title}`}
                            className="rounded-xl border border-outline p-1.5 text-on-surface-variant hover:text-on-surface transition-colors"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePlan(plan.id)}
                            aria-label={`Delete ${plan.title}`}
                            className="rounded-xl border border-outline p-1.5 text-on-surface-variant hover:text-error hover:border-error/40 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Upcoming Future-Day Queue */}
        <aside className="glass-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-outline pb-4">
            <h2 className="font-headline-lg text-lg font-semibold text-on-surface">
              Upcoming Days
            </h2>
            <span className="rounded-full border border-outline bg-surface-container px-2.5 py-0.5 text-xs font-label-sm text-on-surface-variant">
              {upcomingPlans.length}
            </span>
          </div>

          {isLoadingUpcoming ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-on-surface-variant">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Loading upcoming schedule...</span>
            </div>
          ) : upcomingPlans.length === 0 ? (
            <p className="py-8 text-center text-xs sm:text-sm text-on-surface-variant">
              No future-day sessions scheduled yet. Select Tomorrow or pick a
              future date to plan ahead.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {upcomingPlans.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedDate(plan.planned_date)}
                  className={cn(
                    "w-full text-left rounded-2xl border p-3.5 transition-colors",
                    selectedDate === plan.planned_date
                      ? "border-primary/50 bg-primary/10"
                      : "border-outline bg-surface-container hover:border-primary/35"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-label-sm uppercase tracking-wider text-primary">
                      {formatReadableDate(plan.planned_date, todayYMD, tomorrowYMD)} · {plan.planned_date}
                    </span>
                    <span className="text-[10px] font-label-sm uppercase text-on-surface-variant">
                      {plan.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-on-surface truncate">
                    {plan.title}
                  </p>
                  <p className="mt-0.5 text-xs text-on-surface-variant font-label-sm">
                    {plan.work_duration}m work / {plan.break_duration}m break ·{" "}
                    {plan.total_sessions} sessions
                  </p>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
