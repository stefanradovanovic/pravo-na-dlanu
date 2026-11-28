import type { PracticeContent } from "./learning-schema";

type Entry = PracticeContent["questions"][number];

export function parseQuizMarkdown(markdown: string) {
  const bank = new Map<string, Entry[]>();
  const ids = new Set<string>();
  let entries: Entry[] | undefined;
  let offset = 0;
  for (const block of markdown
    .replaceAll("\r\n", "\n")
    .replace(/^-{3,}[ \t]*$/gm, "")
    .split(/(?=^#{2,5} )/m)) {
    const start = offset + 1;
    offset += block.split("\n").length - 1;
    const [heading, ...body] = block.trimEnd().split("\n");
    const fail = (reason: string): never => {
      throw new Error(`quiz-questions.md:${start} (${heading}): ${reason}`);
    };
    if (start === 1 && heading.startsWith("# ")) continue;
    if (heading.startsWith("## ")) {
      entries = undefined;
      if (body.some((line) => line.trim()))
        fail("Unexpected text under law heading");
      continue;
    }
    if (heading.startsWith("### ")) {
      const id = / `([a-z0-9-]+)`$/.exec(heading)?.[1];
      if (!id || bank.has(id))
        throw new Error(`Invalid or duplicate article at line ${start}`);
      if (body.some((line) => line.trim()))
        fail("Unexpected text under article heading");
      entries = [];
      bank.set(id, entries);
      continue;
    }
    if (!entries) throw new Error(`Missing article at line ${start}`);
    const variant = heading.startsWith("##### ");
    const title = heading.replace(/^#{4,5} (?:Питање \d+\. )?/, "");
    const lines = body.map((line) => line.trim()).filter(Boolean);
    const meta =
      /^`([a-z0-9-]+)` · `(scenario|case-study|research)`(?: · `(\d{4}-\d{2}-\d{2})`)?$/.exec(
        lines.shift() ?? "",
      );
    if (!meta || ids.has(meta[1]))
      return fail("Invalid metadata or duplicate question ID");
    const [, id, kind, sourceCheckedAt] = meta;
    ids.add(id);
    const read = (prefix: string) => {
      const line = lines.shift();
      return (
        (line?.startsWith(prefix) && line.slice(prefix.length).trim()) ||
        fail(`Expected ${prefix}`)
      );
    };
    const change = variant ? read("**Промена** ") : undefined;
    const scenario = read("**Ситуација** ");
    const prompt = read("**Питање** ");
    const hint = lines[0]?.startsWith("**Помоћ** ")
      ? read("**Помоћ** ")
      : undefined;
    const choices: Entry["choices"] = [];
    let correctChoiceId = "";
    while (lines.length) {
      const choice = /^- \[([ xX])\] `([a-z0-9-]+)` (.+)$/.exec(lines.shift()!);
      if (!choice) return fail("Expected an answer checkbox and ID");
      if (choice[1] !== " ") {
        if (correctChoiceId) fail("Multiple correct answers");
        correctChoiceId = choice[2];
      }
      choices.push({ id: choice[2], text: choice[3], explanation: read("> ") });
    }
    if (!correctChoiceId) fail("Mark the correct answer with [x]");
    const question = {
      id,
      title,
      scenario,
      prompt,
      kind: kind as Entry["kind"],
      ...(hint && { hint }),
      choices,
      correctChoiceId,
    };
    if (change) {
      const parent = entries.at(-1);
      if (!parent || parent.whatIf || sourceCheckedAt)
        return fail("Invalid follow-up");
      parent.whatIf = { ...question, change };
    } else {
      entries.push({
        ...question,
        ...(sourceCheckedAt && { sourceCheckedAt }),
      });
    }
  }
  return bank;
}
