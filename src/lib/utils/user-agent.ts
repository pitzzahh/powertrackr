// Order matters: Edge and Opera also say "Chrome", and Chrome also says "Safari".
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/Firefox\/|FxiOS/, "Firefox"],
  [/Chrome\/|CriOS/, "Chrome"],
  [/Safari\//, "Safari"],
];
// Android and iOS before Linux and macOS, which their strings also contain.
const SYSTEMS: [RegExp, string][] = [
  [/Android/, "Android"],
  [/iPhone|iPad|iPod/, "iOS"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

const pick = (ua: string, list: [RegExp, string][]) => list.find(([re]) => re.test(ua))?.[1];

/** A short "Browser on OS" label for a stored user-agent string. */
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "Unknown device";
  const browser = pick(ua, BROWSERS);
  const system = pick(ua, SYSTEMS);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown device";
}

/** True for phones and tablets, so the list can show the right icon. */
export const isMobileUserAgent = (ua: string | null | undefined) =>
  !!ua && /Android|iPhone|iPad|iPod|Mobile/.test(ua);
