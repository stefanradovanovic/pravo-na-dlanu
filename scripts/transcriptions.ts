import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { getRegistry, getLawDocument } from "../src/lib/registry";
import type { RegistryRecord } from "../src/lib/registry-types";
import { sha256 } from "./legal-source";
import { assertPisUrl } from "./source-policy";

// The reviewed text lives only in its canonical Markdown document. Never
// overwrite it with the unrelated HTML returned by the register.
export async function restoreTranscriptions(
  records: RegistryRecord[],
  bodies: Map<string, string>,
  refresh: boolean,
) {
  for (const previous of getRegistry().records) {
    const source = previous.transcription;
    if (!source) continue;
    const current = records.find((r) => r.id === previous.id);
    assert(
      current &&
        current.sha256 === previous.sha256 &&
        current.citation === previous.citation &&
        current.title === previous.title,
      "Register entry changed. Review transcription " + previous.id,
    );
    const { markdown } = getLawDocument(previous.id)!;
    assert.equal(
      sha256(markdown),
      source.bodySha256,
      "Transcription changed. Review against the Gazette.",
    );
    if (refresh) {
      assertPisUrl(source.sourceUrl);
      const response = await fetch(source.sourceUrl, {
        signal: AbortSignal.timeout(300000),
      });
      assertPisUrl(response.url);
      assert(response.ok && response.body, "Gazette unavailable");
      const hash = createHash("sha256");
      const reader = response.body.getReader();
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          hash.update(chunk.value);
        }
      } finally {
        reader.releaseLock();
      }
      assert.equal(
        hash.digest("hex"),
        source.sourceSha256,
        "Gazette changed. Review transcription.",
      );
    }
    Object.assign(current, {
      transcription: source,
      sourceNote: previous.sourceNote,
      textStatus: "complete",
      characters: markdown.length,
      textSha256: previous.textSha256,
    });
    bodies.set(current.id, markdown);
  }
}
