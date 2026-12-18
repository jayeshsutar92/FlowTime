import { useCallback, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import FocusCoachPanel from "../components/ai/FocusCoachPanel";
import api from "../services/api";

export default function FocusCoach() {
  const [presetSynced, setPresetSynced] = useState(false);

  const handlePresetCreated = useCallback(() => {
    setPresetSynced(true);
    void api.get("/presets/").catch(() => undefined);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("flowtime:presets-updated"));
    }
  }, []);

  return (
    <main className="pt-24 pb-20 px-4 md:px-margin-desktop max-w-container-max mx-auto w-full">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <header>
          <h1 className="font-headline-lg text-headline-lg md:text-display-xl md:font-display-xl text-on-surface tracking-tight">
            AI Focus Coach
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant max-w-2xl">
            Inspect your verified focus analytics or create Custom Timer presets
            without altering the 25/5/4 Default Timer.
          </p>
        </header>

        {presetSynced && (
          <div className="inline-flex items-center gap-3 rounded-full border border-primary/35 bg-primary/10 px-4 py-2 text-xs font-medium text-on-surface">
            <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            <span>Custom preset saved.</span>
            <Link
              to="/timer/custom"
              className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
            >
              Open Custom Timer
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>

      <FocusCoachPanel onPresetCreated={handlePresetCreated} />
    </main>
  );
}
