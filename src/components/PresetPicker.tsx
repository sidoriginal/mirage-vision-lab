import { PRESETS, type Preset } from "../lib/options";

export function PresetPicker({
  active,
  onPick,
}: {
  active: string | null;
  onPick: (preset: Preset) => void;
}) {
  return (
    <div className="preset-grid">
      {PRESETS.map((preset) => (
        <button
          key={preset.id}
          type="button"
          className={`preset${active === preset.id ? " is-on" : ""}`}
          onClick={() => onPick(preset)}
        >
          <span className="preset-label">{preset.label}</span>
          <span className="preset-hint">{preset.hint}</span>
        </button>
      ))}
    </div>
  );
}
