import { colorFor, objectBits } from "../lib/overlay";
import type { MirageObject } from "../lib/types";

interface Props {
  objects: MirageObject[];
  regions: MirageObject[];
  minScore: number;
  active: number;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
}

function attributeText(object: MirageObject): string {
  return objectBits(object).join(" · ");
}

export function ObjectList({ objects, regions, minScore, active, onHover, onPick }: Props) {
  const shown = objects
    .map((object, index) => ({ object, index }))
    .filter(({ object }) => typeof object.score !== "number" || object.score >= minScore);

  if (!objects.length && !regions.length) {
    return <p className="muted empty-note">This record has no objects. Try lowering the confidence threshold.</p>;
  }

  return (
    <div className="obj-wrap">
      {shown.length ? (
        <ul className="obj-list" onPointerLeave={() => onHover(-1)}>
          {shown.map(({ object, index }) => {
            const bits = attributeText(object);
            return (
              <li key={index}>
                <button
                  type="button"
                  className={`obj-item${index === active ? " is-active" : ""}`}
                  onPointerEnter={() => onHover(index)}
                  onFocus={() => onHover(index)}
                  onClick={() => onPick(index)}
                >
                  <span className="obj-dot" style={{ background: colorFor(index) }} aria-hidden="true" />
                  <span className="obj-name">{object.name ?? "object"}</span>
                  {typeof object.score === "number" ? (
                    <span className="obj-score">{object.score.toFixed(2)}</span>
                  ) : null}
                  {bits ? <span className="obj-bits">{bits}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted empty-note">
          All {objects.length} detected objects are below the current display filter.
        </p>
      )}

      {regions.length ? (
        <>
          <h3 className="sub-head">Regions</h3>
          <p className="muted small">Described entities without a box.</p>
          <ul className="obj-list">
            {regions.map((region, index) => (
              <li key={`region-${index}`}>
                <div className="obj-item is-static">
                  <span className="obj-dot is-hollow" aria-hidden="true" />
                  <span className="obj-name">{region.name ?? "region"}</span>
                  {region.count ? <span className="obj-score">{String(region.count)}</span> : null}
                  <span className="obj-bits">{attributeText(region)}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
