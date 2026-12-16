import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { pushEdition } from "../scripts/news-push.mjs";

const timeline = "content/political-timeline.json";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "vesti-push-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = join(root, "origin.git");
  const publisher = join(root, "publisher");
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" },
    }).trim();
  function commit(dir: string, path: string, value: string) {
    writeFileSync(join(dir, path), value);
    git(dir, "add", path);
    git(dir, "commit", "-m", value);
  }
  function identity(dir: string) {
    git(dir, "config", "user.name", "Test");
    git(dir, "config", "user.email", "test@example.org");
    git(dir, "config", "commit.gpgSign", "false");
  }
  git(root, "init", "--bare", "-b", "master", remote);
  const editor = join(root, "editor");
  git(root, "clone", remote, editor);
  identity(editor);
  mkdirSync(join(editor, "content"));
  commit(editor, timeline, "original");
  git(editor, "push", "origin", "master");
  git(root, "clone", "--depth=1", pathToFileURL(remote).href, publisher);
  identity(publisher);
  commit(publisher, timeline, "validated");
  return { publisher, editor, remote, git, commit };
}

test("a merge during the release wait preserves the merge and prepared edition", (t) => {
  const { publisher, editor, remote, git, commit } = fixture(t);
  git(editor, "switch", "-c", "feature");
  commit(editor, "page.css", "updated");
  git(editor, "switch", "master");
  git(editor, "merge", "--no-ff", "feature", "-m", "Merge feature");
  git(editor, "push", "origin", "master");
  const merged = git(remote, "rev-parse", "master");

  pushEdition(publisher);

  assert.equal(git(remote, "rev-parse", "master^"), merged);
  assert.equal(git(remote, "show", "master:page.css"), "updated");
  assert.equal(git(remote, "show", "master:" + timeline), "validated");
  assert.equal(
    git(publisher, "rev-parse", "HEAD"),
    git(remote, "rev-parse", "master"),
  );
  assert.equal(git(publisher, "show", "HEAD^:" + timeline), "original");
});

test("a concurrent timeline edit cannot be overwritten by a stale edition", (t) => {
  const { publisher, editor, remote, git, commit } = fixture(t);
  commit(editor, timeline, "newer");
  git(editor, "push", "origin", "master");
  assert.throws(() => pushEdition(publisher), /fresh scan/);
  assert.equal(git(remote, "show", "master:" + timeline), "newer");
  assert.equal(git(publisher, "show", "HEAD:" + timeline), "validated");
});
