import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getLibrary } from "../src/lib/content";
import { parseQuizMarkdown } from "../src/lib/quiz-markdown";

const block = [
  "#### Пробно питање",
  "`proba` · `scenario`",
  "**Ситуација** Купац чита рачун.",
  "**Питање** Шта је купио?",
  "- [x] `a` Књигу.",
  "  > На рачуну је књига.",
  "- [ ] `b` Оловку.",
  "  > На рачуну нема оловке.",
].join("\n");
const heading = "### Члан 1. Пример `primer-1`\n";

test("numbered headings and horizontal rules preserve quiz content", () => {
  const followUp = block
    .replace("#### ", "##### ")
    .replace("`proba`", "`promena`")
    .replace(
      "**Ситуација**",
      "**Промена** Купац је сачувао рачун.\n**Ситуација**",
    );
  const plain = heading + block + "\n\n" + followUp;
  const formatted = plain
    .replace("#### Пробно", "#### Питање 1. Пробно")
    .replace(
      "##### Пробно",
      "------------------------\n\n##### Питање 2. Пробно",
    );
  assert.deepEqual(parseQuizMarkdown(formatted), parseQuizMarkdown(plain));
});

test("Markdown rejects missing or ambiguous answer keys and duplicate question IDs", () => {
  assert.throws(
    () => parseQuizMarkdown(heading + block.replace("[x]", "[ ]")),
    /Mark the correct answer/,
  );
  assert.throws(
    () => parseQuizMarkdown(heading + block.replace("[ ]", "[x]")),
    /Multiple correct answers/,
  );
  assert.throws(
    () => parseQuizMarkdown(heading + block + "\n" + block),
    /duplicate question ID/,
  );
});

test("editing a question in Markdown updates the library using its existing ID", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quiz-markdown-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const file of ["laws.json", "learning.json"]) {
    fs.copyFileSync(path.join("content", file), path.join(dir, file));
  }
  const markdown = fs.readFileSync("content/quiz-questions.md", "utf8");
  const [articleId, [original]] = [...parseQuizMarkdown(markdown)][0];
  const prompt = "Како бисте поступили?";
  fs.writeFileSync(
    path.join(dir, "quiz-questions.md"),
    markdown.replace("**Питање** " + original.prompt, "**Питање** " + prompt),
  );
  const article = getLibrary(dir).articles.find(
    (article) => article.id === articleId,
  );
  assert.equal(
    article?.practice?.questions.find((q) => q.id === original.id)?.prompt,
    prompt,
  );
});
