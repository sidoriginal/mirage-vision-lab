import { FIELDS, LANGUAGES, MASK_FORMATS, SECTIONS } from "../lib/options";
import type { FieldName, MaskFormat, OverlayState, RunOptions, SectionName } from "../lib/types";
import { Chip, Segment, Slider, Switch } from "./ui/controls";

interface Props {
  options: RunOptions;
  onChange: (patch: Partial<RunOptions>) => void;
  overlays: OverlayState;
  onOverlays: (patch: Partial<OverlayState>) => void;
  minScore: number;
  onMinScore: (value: number) => void;
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function OptionsPanel({ options, onChange, overlays, onOverlays, minScore, onMinScore }: Props) {
  const maskOn = options.fields.includes("mask");

  return (
    <div className="options">
      <div className="field">
        <span className="field-label">Sections</span>
        <div className="chip-row">
          {SECTIONS.map((section) => (
            <Chip
              key={section.key}
              label={section.label}
              hint={section.hint}
              active={options.sections.includes(section.key)}
              onClick={() => {
                const next = toggle<SectionName>(options.sections, section.key);
                if (!next.length) return;
                onChange({ sections: next });
              }}
            />
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Object fields</span>
        <div className="chip-row">
          {FIELDS.map((field) => (
            <Chip
              key={field.key}
              label={field.label}
              active={options.fields.includes(field.key)}
              onClick={() => {
                const next = toggle<FieldName>(options.fields, field.key);
                if (!next.length) return;
                onChange({ fields: next });
              }}
            />
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Mask format</span>
        <select
          value={options.maskFormat}
          disabled={!maskOn}
          onChange={(event) => onChange({ maskFormat: event.target.value as MaskFormat })}
        >
          {MASK_FORMATS.map((format) => (
            <option key={format.key} value={format.key}>
              {format.label} — {format.hint}
            </option>
          ))}
        </select>
        {!maskOn ? <small className="muted">Add “Masks” to object fields to enable this.</small> : null}
      </div>

      <Slider
        label="Object confidence"
        value={options.conf}
        min={0}
        max={0.95}
        step={0.05}
        format={(value) => value.toFixed(2)}
        onChange={(value) => onChange({ conf: value })}
      />

      <Slider
        label="Text confidence"
        value={options.textConf}
        min={0}
        max={0.95}
        step={0.05}
        format={(value) => value.toFixed(2)}
        disabled={!options.sections.includes("text")}
        onChange={(value) => onChange({ textConf: value })}
      />

      <div className="two-up">
        <Slider
          label="Max objects"
          value={options.maxObjects}
          min={1}
          max={64}
          step={1}
          onChange={(value) => onChange({ maxObjects: value })}
        />
        <Slider
          label="Max text lines"
          value={options.maxTextLines}
          min={0}
          max={64}
          step={1}
          disabled={!options.sections.includes("text")}
          onChange={(value) => onChange({ maxTextLines: value })}
        />
      </div>

      <div className="field">
        <span className="field-label">Frame resolution</span>
        <Segment
          label="Frame resolution"
          value={String(options.maxEdge) as "512" | "768" | "1024"}
          onChange={(value) => onChange({ maxEdge: Number(value) })}
          options={[
            { value: "512", label: "512 px" },
            { value: "768", label: "768 px" },
            { value: "1024", label: "1024 px" },
          ]}
        />
        <small className="muted">Long edge handed to the model. Smaller is faster.</small>
      </div>

      <div className="two-up">
        <label className="field">
          <span className="field-label">Language</span>
          <select value={options.language} onChange={(event) => onChange({ language: event.target.value })}>
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">OCR keywords</span>
          <input
            type="text"
            value={options.keywords}
            placeholder="e.g. EXIT, STOP"
            onChange={(event) => onChange({ keywords: event.target.value })}
          />
        </label>
      </div>

      <div className="divider" />

      <div className="field">
        <span className="field-label">Overlays</span>
        <div className="switch-grid">
          <Switch label="Boxes" checked={overlays.boxes} onChange={(v) => onOverlays({ boxes: v })} />
          <Switch label="Masks" checked={overlays.masks} onChange={(v) => onOverlays({ masks: v })} />
          <Switch label="Labels" checked={overlays.labels} onChange={(v) => onOverlays({ labels: v })} />
          <Switch label="Text boxes" checked={overlays.text} onChange={(v) => onOverlays({ text: v })} />
          <Switch
            label="Spotlight"
            hint="dim all but the pinned mask"
            checked={overlays.spotlight}
            onChange={(v) => onOverlays({ spotlight: v })}
          />
        </div>
      </div>

      <Slider
        label="Hide results under"
        value={minScore}
        min={0}
        max={0.95}
        step={0.05}
        format={(value) => (value === 0 ? "keep all" : `score ${value.toFixed(2)}`)}
        onChange={onMinScore}
      />
      <small className="muted">Filters what is shown; it does not re-run the model.</small>
    </div>
  );
}
