import { describe, expect, it } from "vitest";
import { cleanVerseText } from "./clean";

describe("cleanVerseText", () => {
  it("strips Strong's tags with contents", () => {
    expect(cleanVerseText("For God<S>2316</S> so<S>3779</S> loved<S>25</S> the world<S>2889</S>")).toBe(
      "For God so loved the world",
    );
  });
  it("strips other tags but keeps text", () => {
    expect(cleanVerseText("In the beginning <i>God</i> created<br/>the <b>heaven</b>")).toBe(
      "In the beginning God created the heaven",
    );
  });
  it("decodes entities", () => {
    expect(cleanVerseText("Jesus wept &amp; said &quot;Come&quot; &#8212; &#x2019;ok&rsquo;&nbsp;now")).toBe(
      "Jesus wept & said \"Come\" — ’ok’ now",
    );
  });
  it("collapses whitespace", () => {
    expect(cleanVerseText("  a \n\n  b\t c  ")).toBe("a b c");
  });
  it("handles uppercase and attribute tags", () => {
    expect(cleanVerseText('<S class="x">12</S>Hello<SUP>a</SUP> world')).toBe("Helloa world");
  });
  it("leaves unknown entities alone", () => {
    expect(cleanVerseText("a &bogus; b")).toBe("a &bogus; b");
  });
  it("realistic KJV sample", () => {
    const raw =
      "For<S>1063</S> God<S>2316</S> so<S>3779</S> loved<S>25</S> the world<S>2889</S>, that<S>5620</S> he gave<S>1325</S> his only begotten<S>3439</S> Son<S>5207</S>,";
    expect(cleanVerseText(raw)).toBe("For God so loved the world, that he gave his only begotten Son,");
  });
  it("empty input", () => expect(cleanVerseText("")).toBe(""));
});
