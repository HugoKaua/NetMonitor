import { useEffect, useRef } from "react";
import type { Status } from "../types";

/** Desenho de uma porta RJ45. O cabo encaixa quando o dispositivo responde e sai quando ele cai. */
export function PortArt({ status, lastCheck }: { status: Status; lastCheck: number | null }) {
  const activity = useRef<SVGRectElement>(null);
  const plugged = status === "up" || status === "slow";

  useEffect(() => {
    // O LED da direita pisca a cada verificação, como o de atividade de um switch.
    if (!lastCheck || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    activity.current?.animate([{ opacity: 1 }, { opacity: 0.15 }], { duration: 900, easing: "ease-out" });
  }, [lastCheck]);

  return (
    <svg className={`port-art art-${status}`} viewBox="0 0 60 56" aria-hidden="true">
      <rect className="jack-frame" x="1" y="1" width="58" height="54" rx="4" />
      <rect className="led-link" x="7" y="6" width="13" height="5" rx="1.5" />
      <rect ref={activity} className="led-activity" x="40" y="6" width="13" height="5" rx="1.5" />
      <path className="jack-hole" d="M8 16h44v26h-9v7H17v-7H8z" />
      <path className="jack-pins" d="M14 17v7M18.5 17v7M23 17v7M27.5 17v7M32 17v7M36.5 17v7M41 17v7M45.5 17v7" />
      <svg x="8" y="16" width="44" height="39" viewBox="8 16 44 39">
        <g className={plugged ? "cable-in" : "cable-out"}>
          <path className="cable" d="M24 34h12v30H24z" />
          <path className="cable-shine" d="M26.5 40v24" />
          <path className="plug" d="M12.5 18.5h35v19H37v5H23v-5H12.5z" />
          <path className="plug-pins" d="M16.5 19v6M20.4 19v6M24.3 19v6M28.2 19v6M32 19v6M35.9 19v6M39.8 19v6M43.6 19v6" />
          <path className="plug-clip" d="M25 29h10v10H25z" />
        </g>
      </svg>
    </svg>
  );
}
