import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { articlePassages, citation } from "../src/lib/article-sharing";

function extract(body: string) {
  const doc = new JSDOM(
    "<article><h2>Члан 1.</h2>" +
      body +
      "<h2>Члан 2.</h2><p>Други члан.</p></article>",
  );
  return articlePassages(doc.window.document.querySelector("h2")!);
}

test("citations preserve wording and do not include source notes or the next article", () => {
  const passages = extract(
    "<p>Први <strong>став</strong>.</p><p>Други став.</p><p>*Службени гласник РС, бр. 1.</p><p>Друга глава.</p>",
  );
  assert.deepEqual(passages, [
    { text: "Први став.", paragraph: 1 },
    { text: "Други став.", paragraph: 2 },
  ]);
  assert.equal(
    citation(
      {
        label: "Члан 1.",
        url: "https://pravonadlanu.com/",
        title: "Пример",
        passages,
      },
      passages[1],
    ),
    "„Други став.“\n\nПример — Члан 1. · став 2.",
  );
});

test("complex passages never acquire guessed paragraph numbers", () => {
  assert.deepEqual(
    extract(
      "<p>Следе:</p><ol><li>Прво.</li></ol><p>Завршна одредба.</p><p>3. Следећа тема</p>",
    ),
    [{ text: "Завршна одредба." }],
  );
  assert.deepEqual(
    extract("<p>1) Набрајање.</p><table><tr><td>Табела.</td></tr></table>"),
    [],
  );
});
