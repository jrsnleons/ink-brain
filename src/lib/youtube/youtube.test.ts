import { describe, expect, it } from "vitest";
import { formatTime, parseYouTubeId, thumbnailUrl } from "./index";

const ID = "dQw4w9WgXcQ";

describe("parseYouTubeId", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s`,
    `https://www.youtube.com/watch?feature=share&v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?t=120`,
    `youtu.be/${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}?start=3`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `  https://www.youtube.com/live/${ID}  `,
  ])("accepts %s", (u) => expect(parseYouTubeId(u)).toBe(ID));

  it.each([
    "",
    "hello",
    ID,
    "https://vimeo.com/123456789",
    "https://evil.com/watch?v=" + ID,
    "https://youtube.com.evil.com/watch?v=" + ID,
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/",
    "javascript:alert(1)",
    "ftp://youtu.be/" + ID,
  ])("rejects %j", (u) => expect(parseYouTubeId(u)).toBeNull());
});

describe("formatTime", () => {
  it("formats minutes and hours", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(5)).toBe("0:05");
    expect(formatTime(65)).toBe("1:05");
    expect(formatTime(725.9)).toBe("12:05");
    expect(formatTime(3723)).toBe("1:02:03");
  });
  it("is safe for bad input", () => {
    expect(formatTime(-4)).toBe("0:00");
    expect(formatTime(NaN)).toBe("0:00");
  });
});

describe("thumbnailUrl", () => {
  it("points at ytimg", () => expect(thumbnailUrl(ID)).toBe(`https://i.ytimg.com/vi/${ID}/hqdefault.jpg`));
});
