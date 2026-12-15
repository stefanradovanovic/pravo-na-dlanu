export type Passage = { text: string; paragraph?: number };

export type ShareArticle = {
  title: string;
  label: string;
  url: string;
  passages: Passage[];
};

export function shareReference(article: ShareArticle, passage?: Passage) {
  return (
    article.label +
    (passage?.paragraph ? " · став " + passage.paragraph + "." : "")
  );
}

export function citation(article: ShareArticle, passage?: Passage) {
  const quote = passage ? "„" + passage.text + "“\n\n" : "";
  return quote + article.title + " — " + shareReference(article, passage);
}

export function passageLink(article: ShareArticle, passage?: Passage) {
  return article.url + (passage?.paragraph ? "-stav-" + passage.paragraph : "");
}

export function articleBlocks(heading: Element) {
  const blocks: Element[] = [];
  for (
    let block = heading.nextElementSibling;
    block && !/^H[1-6]$/.test(block.tagName);
    block = block.nextElementSibling
  ) {
    if (block.textContent?.trim()) blocks.push(block);
  }
  return blocks;
}
export function articlePassages(heading: Element) {
  return classifyPassages(
    articleBlocks(heading).map((block) => ({
      text: block.textContent ?? "",
      plain: block.tagName === "P" && !block.querySelector("a,img,sup,sub,br"),
    })),
  );
}

// Do not count lists, source notes or section headings as statutory paragraphs.
export function classifyPassages(
  blocks: { text: string; plain: boolean }[],
): Passage[] {
  const passages: Passage[] = [];
  let simple = true;
  for (const block of blocks) {
    const text = block.text.replace(/\s+/gu, " ").trim();
    if (!text) continue;
    if (
      /^(?:[*†]+\s*)?(?:Напомена[:\s]|Службени (?:гласник|лист)|Брисан је|Престао је да важи)/iu.test(
        text,
      )
    )
      break;
    if (!block.plain || /^(?:\(?\d+[.)]|[а-яђјљњћџ][)]|[-–—•])/iu.test(text)) {
      simple = false;
      continue;
    }
    if (!/[.!?…»”]$/u.test(text)) {
      simple = false;
      continue;
    }
    passages.push({ text });
  }
  if (simple && passages.length > 1)
    return passages.map(({ text }, i) => ({ text, paragraph: i + 1 }));
  return passages;
}
