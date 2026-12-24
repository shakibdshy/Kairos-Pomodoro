import { Check, Clock, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { useEffect, useReducer } from "react";
import { Button } from "@/components/ui/button";
import { ModalOverlay } from "@/components/ui/modal-overlay";
import { usePresetsStore } from "@/features/timer/use-presets-store";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { cn } from "@/lib/cn";
import type { TimerPreset } from "@/lib/db";
import {
  clampDurationSeconds,
  type DurationKind,
  exceedsMaxDuration,
  MAX_DURATION_MINUTES,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
} from "@/lib/duration-limits";

/** The durations of a preset that break the policy, for explaining the block. */
function overLimitDurations(preset: TimerPreset): string[] {
  const labels: string[] = [];
  if (exceedsMaxDuration("work", preset.work_duration)) {
    labels.push(`${preset.work_duration / 60}m focus`);
  }
  if (exceedsMaxDuration("shortBreak", preset.short_break_duration)) {
    labels.push(`${preset.short_break_duration / 60}m break`);
  }
  if (exceedsMaxDuration("longBreak", preset.long_break_duration)) {
    labels.push(`${preset.long_break_duration / 60}m long break`);
  }
  return labels;
}

type PresetUI =
  | { type: "closed" }
  | { type: "browsing" }
  | {
      type: "editing";
      preset: TimerPreset;
      name: string;
      work: number;
      break: number;
      long: number;
    }
  | { type: "saving-new"; name: string };

type UIAction =
  | { type: "OPEN" }
  | { type: "CLOSE" }
  | { type: "START_EDIT"; preset: TimerPreset }
  | { type: "SET_EDIT_NAME"; name: string }
  | { type: "SET_EDIT_WORK"; work: number }
  | { type: "SET_EDIT_BREAK"; break_: number }
  | { type: "SET_EDIT_LONG"; long: number }
  | { type: "END_EDIT" }
  | { type: "START_SAVE" }
  | { type: "SET_NEW_NAME"; name: string }
  | { type: "END_SAVE" };

function uiReducer(state: PresetUI, action: UIAction): PresetUI {
  switch (action.type) {
    case "OPEN":
      return { type: "browsing" };
    case "CLOSE":
      return { type: "closed" };
    case "START_EDIT":
      return {
        type: "editing",
        preset: action.preset,
        name: action.preset.name,
        work: action.preset.work_duration,
        break: action.preset.short_break_duration,
        long: action.preset.long_break_duration,
      };
    case "SET_EDIT_NAME":
      return state.type === "editing" ? { ...state, name: action.name } : state;
    case "SET_EDIT_WORK":
      return state.type === "editing" ? { ...state, work: action.work } : state;
    case "SET_EDIT_LONG":
      return state.type === "editing" ? { ...state, long: action.long } : state;
    case "SET_EDIT_BREAK":
      return state.type === "editing"
        ? { ...state, break: action.break_ }
        : state;
    case "END_EDIT":
      return { type: "browsing" };
    case "START_SAVE":
      return { type: "saving-new", name: "" };
    case "SET_NEW_NAME":
      return state.type === "saving-new"
        ? { ...state, name: action.name }
        : state;
    case "END_SAVE":
      return { type: "browsing" };
  }
}

export function PresetSelector() {
  const [ui, dispatch] = useReducer(uiReducer, { type: "closed" as const });

  const presets = usePresetsStore((s) => s.presets);
  const loadPresets = usePresetsStore((s) => s.loadPresets);
  const applyPreset = usePresetsStore((s) => s.applyPreset);
  const savePreset = usePresetsStore((s) => s.savePreset);
  const editPreset = usePresetsStore((s) => s.editPreset);
  const removePreset = usePresetsStore((s) => s.removePreset);
  const loaded = usePresetsStore((s) => s.loaded);
  const currentDurations = useTimerStore((s) => s.durations);
  const timerStatus = useTimerStore((s) => s.status);

  useEffect(() => {
    if (!loaded) loadPresets();
  }, [loaded, loadPresets]);

  const handleSave = async () => {
    if (ui.type !== "saving-new" || !ui.name.trim()) return;
    await savePreset(ui.name.trim());
    dispatch({ type: "END_SAVE" });
  };

  const handleSaveEdit = async () => {
    if (ui.type !== "editing" || !ui.name.trim()) return;
    useTimerStore.getState().setDurations(ui.work, ui.break, ui.long);
    await editPreset(ui.preset.id, ui.name.trim());
    dispatch({ type: "END_EDIT" });
  };

  const isCurrentPreset = (preset: TimerPreset) => {
    return (
      preset.work_duration === currentDurations.work &&
      preset.short_break_duration === currentDurations.short &&
      preset.long_break_duration === currentDurations.long
    );
  };

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        shape="rounded-full"
        onClick={() => dispatch({ type: "OPEN" })}
        className="gap-2 border-sahara-border/30 cursor-pointer text-sahara-text-secondary hover:text-sahara-primary"
      >
        <Settings2 className="size-4" />
        <span className="text-xs font-bold uppercase tracking-wider">
          Presets
        </span>
      </Button>

      <ModalOverlay
        open={ui.type !== "closed"}
        onClose={() => dispatch({ type: "CLOSE" })}
        maxWidth="max-w-md"
        backdropClassName="bg-sahara-text/40"
      >
        <div className="px-6 py-5 border-b border-sahara-border/10 flex items-center justify-between">
          <div>
            <h3 className="font-serif text-xl text-sahara-text">
              Timer Presets
            </h3>
            <p className="text-xs text-sahara-text-muted uppercase tracking-widest font-bold">
              Quick Switch Configs
            </p>
          </div>
          <button
            type="button"
            onClick={() => dispatch({ type: "CLOSE" })}
            className="p-2 hover:bg-sahara-card rounded-full transition-colors"
          >
            <Plus className="size-5 text-sahara-text-muted rotate-45" />
          </button>
        </div>

        <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2">
          {presets.map((preset) => {
            const active = isCurrentPreset(preset);
            const blocked = overLimitDurations(preset);
            const selectable = blocked.length === 0;
            return (
              // A real <button> is unusable here: each row nests its own edit and
              // delete buttons, so a <button> would be invalid HTML and would also
              // switch `display` to inline-block and centre-align the label.
              // biome-ignore lint/a11y/useSemanticElements: nested action buttons make <button> invalid here and would change layout
              <div
                key={preset.id}
                role="button"
                tabIndex={selectable ? 0 : -1}
                aria-disabled={!selectable}
                title={
                  selectable
                    ? undefined
                    : `Over the ${MAX_DURATION_MINUTES.work}m focus limit — edit this preset to bring it within range`
                }
                className={cn(
                  "group flex items-center justify-between p-4 rounded-2xl border transition-all",
                  selectable
                    ? "cursor-pointer"
                    : "cursor-not-allowed opacity-60",
                  active
                    ? "bg-sahara-primary/5 border-sahara-primary/30 shadow-sm"
                    : "bg-sahara-card/50 border-sahara-border/10",
                  selectable && "hover:border-sahara-primary/20",
                )}
                onClick={() => {
                  if (!selectable || timerStatus !== "idle") return;
                  applyPreset(preset);
                  dispatch({ type: "CLOSE" });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!selectable || timerStatus !== "idle") return;
                    applyPreset(preset);
                    dispatch({ type: "CLOSE" });
                  }
                }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "size-10 rounded-xl flex items-center justify-center transition-colors",
                      active
                        ? "bg-sahara-primary text-sahara-on-primary"
                        : "bg-sahara-surface text-sahara-text-muted",
                    )}
                  >
                    <Clock className="size-5" />
                  </div>
                  <div>
                    <h4
                      className={cn(
                        "text-sm font-bold",
                        active ? "text-sahara-primary" : "text-sahara-text",
                      )}
                    >
                      {preset.name}
                    </h4>
                    <div className="flex items-center gap-2 text-xs text-sahara-text-muted font-medium">
                      <span>{preset.work_duration / 60}m Focus</span>
                      <span className="size-1 rounded-full bg-sahara-border" />
                      <span>{preset.short_break_duration / 60}m Break</span>
                    </div>
                    {blocked.length > 0 && (
                      <p className="mt-1 text-sm font-semibold text-sahara-danger">
                        Over limit: {blocked.join(", ")}. Edit to bring within
                        range.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {active ? (
                    <div className="p-2 rounded-full bg-sahara-primary/10 text-sahara-primary">
                      <Check className="size-4" />
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          dispatch({ type: "START_EDIT", preset });
                        }}
                        className="p-2 text-sahara-text-muted hover:text-sahara-primary hover:bg-sahara-primary/5 rounded-xl opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removePreset(preset.id);
                        }}
                        className="p-2 text-sahara-text-muted cursor-pointer hover:text-sahara-danger hover:bg-sahara-danger/10 rounded-xl opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-5 bg-sahara-card/40 border-t border-sahara-border/10 space-y-4">
          {ui.type === "editing" ? (
            <div className="space-y-4 animate-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-sahara-text-muted uppercase tracking-wider">
                  Edit Preset
                </span>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "END_EDIT" })}
                  className="text-sahara-text-muted cursor-pointer hover:text-sahara-text transition-colors"
                >
                  <Plus className="size-4 rotate-45" />
                </button>
              </div>

              <input
                type="text"
                value={ui.name}
                onChange={(e) =>
                  dispatch({ type: "SET_EDIT_NAME", name: e.target.value })
                }
                placeholder="Preset name"
                className="w-full bg-sahara-surface border border-sahara-border/20 rounded-xl px-4 py-3 text-sm outline-none focus:border-sahara-primary/50 transition-all shadow-inner"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DurationControl
                  label="Focus"
                  value={ui.work}
                  onChange={(v) => dispatch({ type: "SET_EDIT_WORK", work: v })}
                  kind="work"
                  step={300}
                />
                <DurationControl
                  label="Break"
                  value={ui.break}
                  onChange={(v) =>
                    dispatch({ type: "SET_EDIT_BREAK", break_: v })
                  }
                  kind="shortBreak"
                  step={60}
                />
                <DurationControl
                  label="Long Break"
                  value={ui.long}
                  onChange={(v) => dispatch({ type: "SET_EDIT_LONG", long: v })}
                  kind="longBreak"
                  step={60}
                />
              </div>

              <Button
                variant="solid"
                intent="sahara"
                fullWidth
                onClick={handleSaveEdit}
                disabled={!ui.name.trim()}
                className="py-3 shadow-lg shadow-sahara-primary/20"
              >
                Save Changes
              </Button>
            </div>
          ) : ui.type === "saving-new" ? (
            <div className="space-y-4 animate-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-sahara-text-muted uppercase tracking-wider">
                  New Preset Details
                </span>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "END_SAVE" })}
                  className="text-sahara-text-muted hover:text-sahara-text transition-colors"
                >
                  <Plus className="size-4 rotate-45" />
                </button>
              </div>

              <input
                type="text"
                value={ui.name}
                onChange={(e) =>
                  dispatch({ type: "SET_NEW_NAME", name: e.target.value })
                }
                placeholder="Name (e.g. Deep Work)"
                className="w-full bg-sahara-surface border border-sahara-border/20 rounded-xl px-4 py-3 text-sm outline-none focus:border-sahara-primary/50 transition-all shadow-inner"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DurationControl
                  label="Focus"
                  value={currentDurations.work}
                  onChange={(v) =>
                    useTimerStore
                      .getState()
                      .setDurations(
                        v,
                        currentDurations.short,
                        currentDurations.long,
                      )
                  }
                  kind="work"
                  step={300}
                />
                <DurationControl
                  label="Break"
                  value={currentDurations.short}
                  onChange={(v) =>
                    useTimerStore
                      .getState()
                      .setDurations(
                        currentDurations.work,
                        v,
                        currentDurations.long,
                      )
                  }
                  kind="shortBreak"
                  step={60}
                />
                <DurationControl
                  label="Long Break"
                  value={currentDurations.long}
                  onChange={(v) =>
                    useTimerStore
                      .getState()
                      .setDurations(
                        currentDurations.work,
                        currentDurations.short,
                        v,
                      )
                  }
                  kind="longBreak"
                  step={60}
                />
              </div>

              <Button
                variant="solid"
                intent="sahara"
                fullWidth
                onClick={handleSave}
                disabled={!ui.name.trim()}
                className="py-3 shadow-lg shadow-sahara-primary/20 cursor-pointer"
              >
                Confirm & Save Preset
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => dispatch({ type: "START_SAVE" })}
              className="w-full py-4 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest text-sahara-text-muted hover:text-sahara-primary transition-all border border-dashed border-sahara-border/30 rounded-2xl hover:border-sahara-primary/30 hover:bg-sahara-primary/5 group cursor-pointer"
            >
              <Plus className="size-4 group-hover:scale-110 transition-transform" />
              Create New Preset
            </button>
          )}
        </div>

        {timerStatus !== "idle" && (
          <div className="px-6 py-3 bg-sahara-warning/10 text-xs text-sahara-warning font-black text-center uppercase tracking-widest border-t border-sahara-warning/10">
            Timer is active - Mode switching disabled
          </div>
        )}
      </ModalOverlay>
    </div>
  );
}

function DurationControl({
  label,
  value,
  onChange,
  step,
  kind,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step: number;
  kind: DurationKind;
}) {
  const atCeiling = value >= MAX_DURATION_SECONDS[kind];
  const atFloor = value <= MIN_DURATION_SECONDS;

  const nudge = (delta: number) =>
    onChange(clampDurationSeconds(kind, value + delta));

  return (
    <div className="bg-sahara-surface/50 border border-sahara-border/10 rounded-xl p-3">
      <p className="text-xs font-bold text-sahara-text-muted uppercase mb-1">
        {label}
        <span className="ml-1 normal-case tracking-normal">
          max {MAX_DURATION_MINUTES[kind]}m
        </span>
      </p>
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-sahara-text">
          {value / 60}m
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label={`Decrease ${label.toLowerCase()} duration`}
            disabled={atFloor}
            onClick={() => nudge(-step)}
            className="size-5 flex items-center justify-center rounded bg-sahara-card text-sahara-text-muted transition-colors enabled:cursor-pointer enabled:hover:bg-sahara-border/20 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            -
          </button>
          <button
            type="button"
            aria-label={`Increase ${label.toLowerCase()} duration`}
            disabled={atCeiling}
            onClick={() => nudge(step)}
            className="size-5 flex items-center justify-center rounded bg-sahara-card text-sahara-text-muted transition-colors enabled:cursor-pointer enabled:hover:bg-sahara-border/20 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
