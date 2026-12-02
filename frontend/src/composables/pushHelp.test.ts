import { describe, expect, it } from "vitest";
import { browserKind, failureHelp, stateHelp } from "./pushHelp";

const UA = {
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36",
  duckduckgo: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile DuckDuckGo/5 Safari/537.36",
  focus: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0 Focus/133.0",
  operaMini: "Opera/9.80 (Android; Opera Mini/36.2/191.256; U; it) Presto/2.12.423 Version/12.16",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
};

describe("which browser, for push help", () => {
  it("tells apart the browsers that need their own advice", () => {
    expect(browserKind(UA.chromeAndroid, true)).toBe("brave"); // Brave says Chrome; its API gives it away
    expect(browserKind(UA.chromeAndroid, false)).toBe("other");
    expect(browserKind(UA.samsung, false)).toBe("samsung");
    expect(browserKind(UA.duckduckgo, false)).toBe("duckduckgo");
    expect(browserKind(UA.focus, false)).toBe("firefox-focus");
    expect(browserKind(UA.operaMini, false)).toBe("opera-mini");
    expect(browserKind(UA.iphone, false)).toBe("ios");
  });
});

describe("what to say", () => {
  it("points Brave to the setting it keeps off", () => {
    expect(failureHelp("brave")).toMatch(/Usa i servizi Google per i messaggi push/);
  });

  it("sends browsers that never get notifications to one that does", () => {
    for (const kind of ["duckduckgo", "firefox-focus", "opera-mini"] as const) {
      expect(stateHelp("unsupported", kind)).toMatch(/Chrome, Firefox, Edge, Samsung Internet o Safari/);
      expect(failureHelp(kind)).toMatch(/non riceve notifiche/);
    }
  });

  it("mentions private windows and Vivaldi when it can't tell why", () => {
    expect(stateHelp("unsupported", "other")).toMatch(/finestra privata/);
    expect(failureHelp("other")).toMatch(/Vivaldi/);
  });

  it("says nothing while all is well", () => {
    expect(stateHelp("on", "other")).toBeNull();
    expect(stateHelp("off", "brave")).toBeNull();
    expect(stateHelp("unknown", "other")).toBeNull();
  });
});
