import type { Kind } from "../types";

const PATHS: Record<Kind, string> = {
  router: "M3 13h18v6H3zM7 16h.01M11 16h.01M7 13V6M17 13V6",
  switch: "M2 8h20v8H2zM6 11v2M9.5 11v2M13 11v2M16.5 11v2M19 12h.01",
  ap: "M12 18h.01M8.5 14.5a5 5 0 0 1 7 0M5.5 11.3a9.2 9.2 0 0 1 13 0M2.5 8a13.5 13.5 0 0 1 19 0",
  server: "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01M12 7.5h5M12 16.5h5",
  printer: "M7 9V3h10v6M7 17H3V9h18v8h-4M7 14h10v7H7z",
  camera: "M3 6.5l13-3 1.6 6.2-13 3zM17.5 8l3.5-.8M8.5 12v5H4M4 14.5v5",
  other: "M4 5h16v11H4zM9 20h6M12 16v4",
};

export function KindIcon({ kind }: { kind: Kind }) {
  return (
    <svg className="kind-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d={PATHS[kind]} />
    </svg>
  );
}
