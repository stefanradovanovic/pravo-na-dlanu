import { test, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement as h, act } from "react";
import * as React from "react";
import { articleHeadings } from "../src/lib/document-navigation";
import { articleNavigationEntries } from "../src/lib/article-navigation-entries";
import { getCourtDirectory } from "../src/lib/court-directory";
import { getProsecutionDirectory } from "../src/lib/prosecution-directory";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { getLearningCatalog } from "../src/lib/learning-content";

const dom = new JSDOM("<!doctype html><html lang='sr'><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis))
    Object.defineProperty(globalThis, key, {
      value: Reflect.get(dom.window, key),
      configurable: true,
      writable: true,
    });
}
for (const key of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Element",
  "Node",
  "MutationObserver",
  "CustomEvent",
  "Event",
  "KeyboardEvent",
  "MouseEvent",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "HTMLDialogElement",
  "DOMRect",
  "getComputedStyle",
] as const) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
}
Object.assign(globalThis, {
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
  __UI_SDK_STRICT__: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});
Object.defineProperty(dom.window, "matchMedia", {
  value: () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }),
});
dom.window.HTMLElement.prototype.showPopover = function () {};
dom.window.HTMLElement.prototype.hidePopover = function () {};
dom.window.Element.prototype.getAnimations = () => [];
dom.window.Element.prototype.scrollIntoView = function () {};
dom.window.Element.prototype.checkVisibility = () => true;
dom.window.Element.prototype.getClientRects = () =>
  [] as unknown as DOMRectList;
dom.window.document.elementFromPoint = () => null;
dom.window.document.elementsFromPoint = () => [];
const { render, fireEvent, cleanup } = await import("@testing-library/react");
const { createAgent } = await import("@ui-sdk/react/agent");
const { ReaderSettings } = await import("../src/components/reader-settings");
const { ArticleNavigation } =
  await import("../src/components/article-navigation");
const { BackToTop } = await import("../src/components/back-to-top");
const { ThemeToggle } = await import("../src/components/theme-toggle");
const { ProjectSupport } = await import("../src/components/project-support");
const { themeStorageKey } = await import("../src/lib/theme");
const { GlossaryBrowser } =
  await import("../src/components/learning/glossary-browser");
const { InstitutionDirectory } =
  await import("../src/app/institucije/institution-directory");
const { CourtDirectory } =
  await import("../src/app/institucije/court-directory");
const { institutionGroups } = await import("../src/lib/institution-directory");
const { LearningWorkspace } =
  await import("../src/components/learning/learning-workspace");
const { ElectionArchive } = await import("../src/app/izbori/election-archive");
const { electionEras } = await import("../content/elections/archive");
const { HallPollControls } = await import("../analytics/hall-polls.jsx");
const agent = createAgent();
test("the news controls expose search and ranking actions to the UI agent", async () => {
  const { NewsControls } = await import("../src/app/vesti/news-controls");
  const view = render(
    h(NewsControls, {
      filter: "Све",
      query: "",
      latest: true,
      order: "Најновије",
      saved: 0,
      select: () => {},
      search: () => {},
      setOrder: () => {},
    }),
  );
  try {
    await act(async () => {});
    for (const label of ["Претражи вести", "Најновије", "Сачувано", "Најпопуларније"]) {
      assert.ok(
        agent
          .snapshot()
          .some((entry) => entry.label === label && !entry.offPage),
        label,
      );
    }
  } finally {
    view.unmount();
  }
});
after(() => {
  cleanup();
  dom.window.close();
});

test("an agent can reopen a finished hall poll through the named dashboard action", async () => {
  const originalFetch = globalThis.fetch;
  const poll = {
    id: "finished-poll",
    question: "Изаберите кандидата",
    status: "finished",
    ticker: "Победник: Први",
    revision: 4,
    options: [{ id: "1", label: "Први", votes: 7 }],
    winnerIds: ["1"],
    refreshMinutes: 15,
    refreshedAt: null,
    nextRefreshAt: null,
  };
  const commands: unknown[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "POST") {
      commands.push(JSON.parse(String(init.body)));
      Object.assign(poll, { status: "open", revision: 5, winnerIds: [] });
    }
    return Response.json({ currentId: poll.id, polls: [poll] });
  };
  const view = render(h(HallPollControls));
  try {
    await act(async () => {});
    const label = "Поново отвори гласање";
    assert.ok(
      agent.snapshot().some((entry) => !entry.offPage && entry.label === label),
    );
    assert.match(view.container.textContent, /задржава све гласове/);
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: label, action: "press" }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.deepEqual(commands, [
      { operation: "reopen", pollId: poll.id, revision: 4 },
    ]);
    assert.ok(view.getByRole("button", { name: "Паузирај гласање" }));
    assert.equal(view.queryByRole("button", { name: label }), null);
    assert.doesNotMatch(view.container.textContent, /Победничка опција/);
  } finally {
    view.unmount();
    globalThis.fetch = originalFetch;
  }
});

test("an agent can remove and restore a named office card", async () => {
  const originalFetch = globalThis.fetch;
  const card = {
    id: "2",
    label: "Бранимир Несторовић",
    votes: 7,
    hidden: false,
  };
  const poll = {
    id: "office-poll",
    question: "Изаберите кандидата",
    status: "open",
    ticker: "Изаберите кандидата",
    revision: 4,
    options: [card],
    winnerIds: [],
    refreshMinutes: 15,
    refreshedAt: null,
    nextRefreshAt: null,
  };
  const commands: unknown[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "POST") {
      const command = JSON.parse(String(init.body));
      commands.push(command);
      card.hidden = !command.visible;
      poll.revision++;
    }
    return Response.json({ currentId: poll.id, polls: [poll] });
  };
  const view = render(
    h(HallPollControls, { room: "office", serverNow: undefined }),
  );
  try {
    await act(async () => {});
    for (const action of ["Уклони", "Врати"]) {
      const label = `${action} картицу ${card.label}`;
      assert.ok(
        agent
          .snapshot()
          .some((entry) => !entry.offPage && entry.label === label),
      );
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: label, action: "press" }],
        });
        assert.ok(result.ok, result.error?.message);
      });
    }
    assert.deepEqual(
      commands,
      [false, true].map((visible, i) => ({
        operation: "set-card-visibility",
        optionId: card.id,
        pollId: poll.id,
        revision: 4 + i,
        visible,
        room: "office",
      })),
    );
  } finally {
    view.unmount();
    globalThis.fetch = originalFetch;
  }
});

test("an agent can open the support dialog and find the PayPal link", async () => {
  const view = render(h(ProjectSupport, { labeled: true }));
  try {
    const trigger = agent
      .snapshot()
      .find(
        (entry) =>
          !entry.offPage &&
          entry.component === "dialog" &&
          entry.label === "Донирај",
      );
    assert.ok(trigger);
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: trigger.ref, action: "press" }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    const label = "Отвори PayPal у новој картици";
    const labels = agent
      .snapshot()
      .filter((entry) => !entry.offPage)
      .map((entry) => entry.label);
    assert.ok(
      labels.includes(label),
      `Expected ${label} among ${labels.join(", ")}`,
    );
  } finally {
    view.unmount();
  }
});

test("an agent can change the theme through the named toggle", async () => {
  const view = render(h(ThemeToggle));
  const label = "Тамна тема";
  try {
    const toggle = view.getByRole("button", { name: label });
    assert.equal(toggle.getAttribute("aria-pressed"), "true");
    assert.ok(
      agent.snapshot().some((entry) => !entry.offPage && entry.label === label),
    );
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: label, action: "press" }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.equal(document.documentElement.dataset.theme, "light");
    assert.equal(window.localStorage.getItem(themeStorageKey), "light");
    assert.equal(toggle.getAttribute("aria-pressed"), "false");
  } finally {
    view.unmount();
    delete document.documentElement.dataset.theme;
    window.localStorage.removeItem(themeStorageKey);
  }
});

test("an agent can filter institutions through the directory search", async () => {
  const courts = getCourtDirectory();
  const view = render(
    h(InstitutionDirectory, {
      groups: institutionGroups,
      courts,
      prosecutions: getProsecutionDirectory(courts),
    }),
  );
  const label = "Пронађи институцију";
  try {
    assert.ok(
      agent.snapshot().some((entry) => !entry.offPage && entry.label === label),
    );
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: label, action: "setValue", args: ["pasos"] }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.ok(
      view.getByRole("heading", { name: "Министарство унутрашњих послова" }),
    );
    assert.equal(
      view.queryByRole("heading", { name: "Министарство здравља" }),
      null,
    );
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: label, action: "setValue", args: ["Ivica Dacic"] }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    const ministry = view.getByRole("article");
    assert.match(ministry.textContent ?? "", /Ивица Дачић/);
    assert.equal(
      view
        .getByRole("link", { name: "+381 11 274-00-00" })
        .getAttribute("href"),
      "tel:+381112740000",
    );
  } finally {
    view.unmount();
  }
});

test("an agent can search court names and territories through the named input", async () => {
  const view = render(
    h(CourtDirectory, { data: getCourtDirectory("2026-11-25") }),
  );
  const label = "Пронађи суд";
  try {
    assert.ok(
      agent.snapshot().some((entry) => !entry.offPage && entry.label === label),
    );
    for (const query of [
      "основни суд чачак",
      "Osnovni sud Čačak",
      "osnovni sud cacak",
    ]) {
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: label, action: "setValue", args: [query] }],
        });
        assert.ok(result.ok, result.error?.message);
      });
      assert.ok(view.getByText("Основни суд у Чачку", { exact: true }));
      assert.equal(
        view.queryByText("Основни суд у Нишу", { exact: true }),
        null,
      );
    }
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: label, action: "setValue", args: ["upravni sud nis"] }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.ok(view.getByText("Одељење у Нишу", { exact: true }));
    for (const query of ["Zemun", "Земун"]) {
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: label, action: "setValue", args: [query] }],
        });
        assert.ok(result.ok, result.error?.message);
      });
      assert.match(view.getByRole("status").textContent ?? "", /„Земун“/);
      assert.ok(view.getByText("Апелациони суд у Београду", { exact: true }));
      const basicCourt = view
        .getByText("Трећи основни суд у Београду", { exact: true })
        .closest("li");
      assert.match(
        basicCourt?.textContent ?? "",
        /1\. март 2027.*Четврти основни суд/,
      );
    }
    for (const [query, expectedNotice] of [
      ["Kosjeric", /добија судску јединицу у Косјерићу/],
      ["Arilje", null],
    ] as const) {
      await act(async () => {
        const result = await agent.act({
          steps: [{ ref: label, action: "setValue", args: [query] }],
        });
        assert.ok(result.ok, result.error?.message);
      });
      assert.ok(view.getByText("Основни суд у Пожеги", { exact: true }));
      if (expectedNotice) assert.ok(view.getByText(expectedNotice));
      else
        assert.equal(
          view.queryByText(/добија судску јединицу у Косјерићу/),
          null,
        );
    }
  } finally {
    view.unmount();
  }
});

test("an agent can search the glossary through its named input and reset the filter", async () => {
  const references = [{ source: "ustav", label: "Устав, чл. 170" }];
  const view = render(
    h(GlossaryBrowser, {
      topics: [
        {
          id: "sudovi",
          title: "Судови",
          entries: [
            {
              id: "zalba",
              title: "Жалба",
              definition: "Правно средство.",
              references,
            },
            {
              id: "sud",
              title: "Суд",
              definition: "Одлучује у предмету.",
              references,
            },
          ],
        },
      ],
      sources: { ustav: { url: "https://www.pravno-informacioni-sistem.rs/" } },
    }),
  );
  try {
    const search = agent
      .snapshot()
      .find((entry) => !entry.offPage && entry.label === "Претражи речник");
    const searchLabel = search?.label;
    assert.ok(searchLabel);
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: searchLabel, action: "setValue", args: ["zalba"] }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.ok(view.getByRole("heading", { name: "Жалба" }));
    assert.equal(view.queryByRole("heading", { name: /^Суд$/ }), null);
    fireEvent.click(
      view.getByRole("button", { name: "Прикажи све одреднице" }),
    );
    assert.equal(document.activeElement, view.getByRole("searchbox"));
    assert.ok(view.getByRole("heading", { name: /^Суд$/ }));
  } finally {
    view.unmount();
  }
});

test("an agent can find and filter the election archive through its named controls", async () => {
  const view = render(h(ElectionArchive, { eras: electionEras }));
  try {
    assert.ok(
      agent
        .snapshot()
        .some(({ label, offPage }) => !offPage && label === "Пронађи изборе"),
    );
    const types = agent
      .snapshot()
      .find(({ label, offPage }) => !offPage && label === "Врста избора");
    const local = types?.items?.find((item) => item.label === "Локални");
    const typeLabel = types?.label;
    assert.ok(typeLabel && local);
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: "Пронађи изборе", action: "setValue", args: ["Vucic 2022"] },
        ],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.match(
      view.getByRole("status").textContent ?? "",
      /Пронађени записи: 1/,
    );
    assert.ok(view.container.querySelector("#skupstina-2022"));
    assert.equal(view.queryByRole("heading", { name: "После Тита" }), null);
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: typeLabel, action: "setValue", args: [local.value] }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.ok(view.getByRole("tab", { name: "Локални", selected: true }));
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Периоди", action: "setOpen", args: [true] }],
      });
      assert.ok(result.ok, result.error?.message);
    });
    const periods = view.getByRole("button", { name: "Периоди" });
    assert.ok(periods.hasAttribute("data-open"));
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: "Историјски периоди", action: "setOpen", args: [false] },
        ],
      });
      assert.ok(result.ok, result.error?.message);
    });
    assert.ok(periods.hasAttribute("data-closed"));
    assert.ok(
      view.getByRole("heading", { name: "Избори за Скупштину града Београда" }),
    );
    assert.equal(
      view.queryByRole("heading", { name: "Избори за председника Републике" }),
      null,
    );
  } finally {
    view.unmount();
  }
});

test("a theme opens its quiz directly without a second exercise selector", async () => {
  const view = render(
    h(
      AppRouterContext.Provider,
      {
        value: {
          back() {},
          forward() {},
          refresh() {},
          prefetch() {},
          push() {},
          replace() {},
          bfcacheId: "test",
        },
      },
      h(
        SearchParamsContext.Provider,
        { value: new URLSearchParams({ tema: "rad" }) },
        h(LearningWorkspace, { catalog: getLearningCatalog() }),
      ),
    ),
  );
  try {
    assert.ok(view.getByRole("group", { name: "Понуђени одговори" }));
    assert.equal(view.queryByText("Друге вежбе"), null);
  } finally {
    view.unmount();
    window.localStorage.clear();
  }
});

test("the floating control becomes available after scrolling and restores focus when pressed by an agent", async (t) => {
  let reportIntersection: IntersectionObserverCallback | undefined;
  const scrollTo = t.mock.method(dom.window, "scrollTo", () => {});
  const originalObserver = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    constructor(callback: IntersectionObserverCallback) {
      reportIntersection = callback;
    }
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  const name = "Назад на врх странице";
  const view = render(
    h(
      "div",
      null,
      h("div", { id: "page-top" }),
      h("a", { id: "site-brand", href: "/" }, "Право на длану"),
      h(BackToTop),
    ),
  );
  try {
    assert.equal(view.queryByRole("button", { name }), null);
    await act(async () => {
      assert.ok(reportIntersection);
      reportIntersection(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    assert.ok(
      agent.snapshot().some((entry) => !entry.offPage && entry.label === name),
    );
    const result = await agent.act({ steps: [{ ref: name, action: "press" }] });
    assert.ok(result.ok, result.error?.message);
    assert.deepEqual(scrollTo.mock.calls[0]?.arguments, [{ top: 0 }]);
    assert.equal(document.activeElement?.id, "site-brand");
  } finally {
    view.unmount();
    globalThis.IntersectionObserver = originalObserver;
  }
});

test("reader settings are named, operable by agents, bounded, and leave the law intact", async () => {
  const view = render(
    h(
      "main",
      { className: "full-document" },
      h(ReaderSettings),
      h(
        "article",
        { id: "tekst-zakona" },
        "Изворни текст прописа остаје непромењен.",
      ),
    ),
  );
  const names = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== "more")
    .map((entry) => entry.label);
  for (const name of [
    "Смањи текст",
    "Увећај текст",
    "Врати подразумевану величину текста",
  ])
    assert.ok(names.includes(name), name);
  assert.ok(names.every(Boolean), "Every exposed control has a name");
  const article = view.container.querySelector("article")!;
  const before = article.textContent;
  const reader = view.container.querySelector("main")!;
  assert.equal(reader.style.getPropertyValue("--reader-font-size"), "");
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Увећај текст", action: "press" }],
      });
      assert.equal(result.ok, true, result.error?.message);
    });
  }
  assert.equal(reader.style.getPropertyValue("--reader-font-size"), "24px");
  assert.equal(
    (view.getByRole("button", { name: "Увећај текст" }) as HTMLButtonElement)
      .disabled,
    true,
  );
  fireEvent.click(
    view.getByRole("button", { name: "Врати подразумевану величину текста" }),
  );
  assert.equal(reader.style.getPropertyValue("--reader-font-size"), "");
  fireEvent.click(view.getByRole("button", { name: "Увећај текст" }));
  fireEvent.click(view.getByRole("button", { name: "Смањи текст" }));
  assert.equal(reader.style.getPropertyValue("--reader-font-size"), "15px");
  assert.equal(
    (view.getByRole("button", { name: "Смањи текст" }) as HTMLButtonElement)
      .disabled,
    true,
  );
  assert.equal(article.textContent, before);
  cleanup();
});

test("article search accepts agent changes and both scripts without losing native fragments", async () => {
  const markdown =
    "Република Србија\n\n## Члан 1.\n\nТекст.\n\n## Члан 12а.\n\nДруги текст.\n\n## Члан 1.\n";
  const headings = articleHeadings(markdown);
  const view = render(
    h(
      "main",
      { className: "full-document" },
      h(
        "aside",
        { className: "reader-sidebar" },
        h(ArticleNavigation, {
          headings: articleNavigationEntries(headings, markdown, {
            id: "test",
          }),
        }),
      ),
      h(
        "article",
        {},
        ...headings.map((heading) =>
          h(
            "h2",
            { key: heading.id, id: heading.id, tabIndex: -1 },
            heading.label,
          ),
        ),
      ),
    ),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== "more");
  assert.ok(
    entries.every((entry) => Boolean(entry.label)),
    "Every exposed reader control has a name",
  );
  assert.ok(entries.some((entry) => entry.label === "Иди на члан"));
  for (const query of ["Члан 12а", "Član 12a", "clan 12a"]) {
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Иди на члан", action: "setValue", args: [query] }],
      });
      assert.equal(result.ok, true, result.error?.message);
    });
    assert.equal(
      view.container.querySelectorAll(".article-navigation li a").length,
      1,
    );
    assert.equal(
      view.container
        .querySelector(".article-navigation li a")
        ?.getAttribute("href"),
      "#clan-12a",
    );
  }
  assert.equal(headings[0].subtitle, "Република Србија");
  assert.equal(
    headings[1].subtitle,
    undefined,
    "A sentence from the source is not a caption",
  );
  assert.equal(headings[2].id, "clan-1-2");
  assert.equal(
    view.container.querySelector("details")?.open,
    false,
    "Contents start collapsed while the article links remain in the document",
  );
  cleanup();
});
