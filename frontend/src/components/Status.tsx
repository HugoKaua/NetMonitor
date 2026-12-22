import { STATUS_LABEL } from "../format";
import type { Status as StatusName } from "../types";

/** Cor nunca vem sozinha: o texto sempre diz o estado. */
export function Status({ value }: { value: StatusName }) {
  return (
    <span className={`status status-${value}`}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABEL[value]}
    </span>
  );
}
