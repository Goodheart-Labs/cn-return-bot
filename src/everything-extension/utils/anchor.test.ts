import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { findQuoteMatch, indexContainer } from "./anchor";

/** The page text a quote is found on, from the first to the last character. */
function foundText(html: string, quote: string): string | null {
  const { document } = parseHTML(`<html><body>${html}</body></html>`);
  const index = indexContainer(document.body as unknown as Element);
  const match = findQuoteMatch(index, quote);
  if (!match) return null;
  const raw = index.segments.map(({ node }) => node.data).join("");
  const at = ({ node, offset }: { node: Text; offset: number }) => index.segments.find((segment) => segment.node === node)!.start + offset;
  return raw.slice(at(match.start), at(match.end) + 1);
}

describe("finding a quote on the page", () => {
  test("across elements, quotes and punctuation that differ", () => {
    expect(foundText("<p>He said: “the <em>moon</em> is made – mostly – of cheese”.</p>", 'the moon is made - mostly - of cheese')).toBe("the moon is made – mostly – of cheese");
  });

  test("Russian: the passage itself, not only its numbers", () => {
    const html = "<p>В 1941 году было иначе. Тогда Красная армия потеряла 3,8 миллиона человек. В 1943 году стало лучше.</p>";
    expect(foundText(html, "Тогда Красная армия потеряла 3,8 миллиона человек")).toBe("Тогда Красная армия потеряла 3,8 миллиона человек");
  });

  test("Arabic, with and without vowel marks", () => {
    expect(foundText("<p>قال: المنشور لا يذكر سببَ حُكم السجن هنا.</p>", "المنشور لا يذكر سبب حكم السجن")).toBe("المنشور لا يذكر سببَ حُكم السجن");
  });

  test("Chinese", () => {
    expect(foundText("<p>背景。这是一个关于太阳系第九行星的报道。结束。</p>", "这是一个关于太阳系第九行星的报道")).toBe("这是一个关于太阳系第九行星的报道");
  });

  test("an accent written as one character or as two", () => {
    expect(foundText("<p>La Mère de Famille opened in Paris.</p>", "La Mère de Famille opened")).toBe("La Mère de Famille opened");
  });

  test("a footnote marker the quote leaves out, while a subscript stays part of its word", () => {
    expect(foundText("<p>The tax rose by 12 percent² over the decade.</p>", "The tax rose by 12 percent over the decade")).toBe("The tax rose by 12 percent² over the decade");
    expect(foundText("<p>Emissions of CO₂ fell by a third.</p>", "Emissions of CO2 fell by a third")).toBe("Emissions of CO₂ fell by a third");
  });

  test("a character that is searched as two keeps the rest in place", () => {
    expect(foundText("<p>The ﬁrst ofﬁcial report came out 𝘁𝗼𝗱𝗮𝘆 in print.</p>", "official report came out today")).toBe("ofﬁcial report came out 𝘁𝗼𝗱𝗮𝘆");
  });
});
