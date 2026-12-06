import { describe, it, expect } from "vitest";
import { describeUserAgent, isMobileUserAgent } from "#lib/utils/user-agent.js";

const CHROME_WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EDGE_WIN = `${CHROME_WIN} Edg/131.0.0.0`;
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-A065F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

describe("describeUserAgent", () => {
  it.each([
    [CHROME_WIN, "Chrome on Windows"],
    [EDGE_WIN, "Edge on Windows"],
    [SAFARI_IPHONE, "Safari on iOS"],
    [CHROME_ANDROID, "Chrome on Android"],
    [FIREFOX_LINUX, "Firefox on Linux"],
    ["curl/8.5.0", "Unknown device"],
    [null, "Unknown device"],
  ])("%s → %s", (ua, label) => {
    expect(describeUserAgent(ua)).toBe(label);
  });

  it("flags phones as mobile", () => {
    expect(isMobileUserAgent(CHROME_ANDROID)).toBe(true);
    expect(isMobileUserAgent(SAFARI_IPHONE)).toBe(true);
    expect(isMobileUserAgent(CHROME_WIN)).toBe(false);
    expect(isMobileUserAgent(null)).toBe(false);
  });
});
