// SiteSearch state machine against synthetic jsdom pages. The DOM here is a
// stand-in for probing — it proves the race/supersede/cap logic, not that the
// real YouTube Music page looks like this.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fillControlledInput, SiteSearch } from "../../src/adapter/search";

// Page shell: search input + an empty results root. Result rows are appended
// AFTER a search starts — the machine only accepts post-submit mutations.
function pageShell(): void {
  document.body.innerHTML = `
    <ytmusic-search-box><input type="search"></ytmusic-search-box>
    <ytmusic-search-page>
      <ytmusic-section-list-renderer id="root"></ytmusic-section-list-renderer>
    </ytmusic-search-page>`;
}

function addRows(count: number): void {
  const root = document.getElementById("root")!;
  for (let i = 0; i < count; i += 1) {
    const row = document.createElement("ytmusic-responsive-list-item-renderer");
    row.innerHTML = `
      <span class="title">Song ${i}</span>
      <span class="subtitle">Artist ${i} • Album • 3:0${i % 10}</span>
      <img src="https://i.ytimg.com/vi/abc${i}/hq.jpg">
      <ytmusic-play-button-renderer></ytmusic-play-button-renderer>`;
    root.append(row);
  }
}

async function radioSearch() {
  pageShell();
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() =>
    Object.assign([new DOMRect(0, 0, 24, 24)], { item: () => null }));
  const search = new SiteSearch(document);
  const { token, promise } = search.search("query", 500);
  addRows(2);
  const rows = [...document.querySelectorAll("ytmusic-responsive-list-item-renderer")];
  for (const row of rows) {
    row.insertAdjacentHTML("beforeend", `<ytmusic-menu-renderer><yt-button-shape>
      <button aria-label="Action menu"></button></yt-button-shape></ytmusic-menu-renderer>`);
  }
  const result = await promise;
  return { search, token, rows, result };
}

const mixMenu = () => readFileSync("web/tests/fixtures/mix-menu-2026-10-02.html", "utf8");

// Mirrors the 2026-10-05 observation (fixtures/player-page-2026-10-05.json):
// an open player page hides the search page; the player bar toggle closes it.
function openPlayerPage({ withToggle = true, closes = true } = {}) {
  const page = document.querySelector("ytmusic-search-page") as HTMLElement;
  page.style.visibility = "hidden";
  document.body.insertAdjacentHTML("beforeend", `<ytmusic-app-layout player-page-open>
    <ytmusic-player-bar>${withToggle ? '<yt-icon-button class="toggle-player-page-button"></yt-icon-button>' : ""}
    </ytmusic-player-bar></ytmusic-app-layout>`);
  const layout = document.querySelector("ytmusic-app-layout")!;
  const events: string[] = [];
  layout.querySelector(".toggle-player-page-button")?.addEventListener("click", () => {
    events.push("close player page");
    if (!closes) return;
    layout.removeAttribute("player-page-open");
    page.style.visibility = "";
  });
  return events;
}

describe("SiteSearch", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("fillControlledInput sets a controlled-style input value", () => {
    const input = document.createElement("input");
    let observed = "";
    input.addEventListener("input", (e) => {
      observed = (e.target as HTMLInputElement).value;
    });
    fillControlledInput(input, "test query");
    expect(input.value).toBe("test query");
    expect(observed).toBe("test query");
  });

  it("resolves with normalized song rows after results mutate", async () => {
    pageShell();
    const s = new SiteSearch(document);
    const { token, promise } = s.search("anything", 500);
    addRows(3);
    const result = await promise;
    expect(result.searchToken).toBe(token);
    expect(result.results.length).toBe(3);
    const first = result.results[0]!;
    expect(first.kind).toBe("song");
    expect(first.title).toBe("Song 0");
    expect(first.artists[0]).toContain("Artist 0");
    expect(first.supported).toBe(true);
    expect(first.resultId.startsWith(`${token}/`)).toBe(true);
  });

  it("a newer query supersedes the older one (stale rejection)", async () => {
    pageShell();
    const s = new SiteSearch(document);
    const first = s.search("old query", 5000);
    const second = s.search("new query", 5000);
    await expect(first.promise).rejects.toThrow(/superseded/i);
    addRows(1);
    const res = await second.promise;
    expect(res.searchToken).toBe(second.token);
  });

  it("caps results at 30 and reports complete honestly", async () => {
    pageShell();
    const s = new SiteSearch(document);
    const { promise } = s.search("q", 500);
    addRows(40);
    const res = await promise;
    expect(res.results.length).toBe(30);
    expect(res.complete).toBe(false);
  });

  it("times out instead of hanging forever", async () => {
    pageShell();
    const s = new SiteSearch(document);
    const { promise } = s.search("q", 50);
    await expect(promise).rejects.toThrow(/deadline/i);
  });

  it("playResult re-resolves by identity, not row index", async () => {
    pageShell();
    const s = new SiteSearch(document);
    const { token, promise } = s.search("q", 500);
    addRows(2);
    const res = await promise;
    const target = res.results[1]!;

    // Reorder the DOM: the second row now sits first — identity must win.
    const rows = document.querySelectorAll("ytmusic-responsive-list-item-renderer");
    rows[0]!.parentElement!.append(rows[0]!);
    const clicks: string[] = [];
    for (const el of document.querySelectorAll("ytmusic-play-button-renderer")) {
      (el as HTMLElement).click = function (this: HTMLElement) {
        clicks.push(
          this.parentElement?.querySelector(".title")?.textContent ?? "?",
        );
      };
    }
    const out = s.playResult(token, target.resultId);
    expect(out.ok).toBe(true);
    expect(clicks).toEqual(["Song 1"]);
  });

  it("does not play a lookalike when the chosen one of two identical results is gone", async () => {
    pageShell();
    const search = new SiteSearch(document);
    const { token, promise } = search.search("q", 500);
    addRows(1);
    const first = document.querySelector("ytmusic-responsive-list-item-renderer")!;
    const second = first.cloneNode(true) as Element;
    first.after(second);
    const { results } = await promise;
    const click = vi.fn();
    first.addEventListener("click", click);

    second.remove();

    expect(search.playResult(token, results[1]!.resultId).ok).toBe(false);
    expect(click).not.toHaveBeenCalled();
  });

  it("tells a result without artists from a fuller one with the same title", async () => {
    for (const gone of [0, 1]) {
      pageShell();
      const search = new SiteSearch(document);
      const { token, promise } = search.search("q", 500);
      addRows(1);
      const full = document.querySelector("ytmusic-responsive-list-item-renderer")!;
      const bare = full.cloneNode(true) as Element;
      bare.querySelector(".subtitle")!.remove();
      full.before(bare);
      const { results } = await promise;
      expect(results.map((result) => result.artists.length > 0)).toEqual([false, true]);

      const rows = [bare, full];
      rows[gone]!.remove();
      const click = vi.fn();
      rows[1 - gone]!.addEventListener("click", click);

      // Only the bare row itself can be the result that was chosen.
      expect(search.playResult(token, results[0]!.resultId).ok).toBe(gone === 1);
      expect(click).toHaveBeenCalledTimes(gone);
    }
  });

  it("still plays a distinct result after the site redraws its row", async () => {
    const { search, token, rows, result } = await radioSearch();
    const redrawn = rows[0]!.cloneNode(true) as Element;
    rows[0]!.replaceWith(redrawn);
    const click = vi.fn();
    redrawn.addEventListener("click", click);

    expect(search.playResult(token, result.results[0]!.resultId).ok).toBe(true);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("rejects stale result handles after cancellation", async () => {
    pageShell();
    const s = new SiteSearch(document);
    const { token, promise } = s.search("q", 500);
    addRows(1);
    const res = await promise;
    s.cancelCurrent();
    expect(s.playResult(token, res.results[0]!.resultId).ok).toBe(false);
  });

  it("ignores cached rows outside the search root and deduplicates selector matches", async () => {
    pageShell();
    document.body.insertAdjacentHTML("beforeend", `
      <ytmusic-responsive-list-item-renderer>
        <span class="title">Old home result</span><span class="subtitle">Home artist</span>
        <ytmusic-play-button-renderer></ytmusic-play-button-renderer>
      </ytmusic-responsive-list-item-renderer>`);
    const search = new SiteSearch(document);
    const { promise } = search.search("query", 500);
    document.getElementById("root")!.innerHTML = `
      <ytmusic-shelf-renderer><ytmusic-responsive-list-item-renderer>
        <span class="title">Search song</span><span class="subtitle">Artist • 3:00</span>
        <ytmusic-play-button-renderer></ytmusic-play-button-renderer>
      </ytmusic-responsive-list-item-renderer></ytmusic-shelf-renderer>`;
    expect((await promise).results.map((row) => row.title)).toEqual(["Search song"]);
  });

  it("opens the re-resolved result menu and activates only its captured mix link", async () => {
    const { search, token, rows, result } = await radioSearch();
    expect(result.results[1]?.radioSupported).toBe(true);
    rows[0]!.parentElement!.append(rows[0]!);
    const menu = rows[1]!.querySelector("button")!;
    const play = vi.fn();
    rows[1]!.querySelector("ytmusic-play-button-renderer")!.addEventListener("click", play);
    const mix = vi.fn((event: Event) => event.preventDefault());
    const shuffle = vi.fn();
    menu.addEventListener("click", () => {
      document.body.insertAdjacentHTML("beforeend", mixMenu());
      document.querySelector("[aria-label='Start mix'] a")!.addEventListener("click", mix);
      document.querySelector("[aria-label='Shuffle play'] a")!.addEventListener("click", shuffle);
    });
    const prepared = await search.prepareRadio(token, result.results[1]!.resultId, 500);
    expect(prepared.ok).toBe(true);
    expect(mix).not.toHaveBeenCalled();
    if (!prepared.ok) throw new Error(prepared.error);
    expect(prepared.playlistId).toBe("fixture-mix");
    expect(prepared.activate().ok).toBe(true);
    expect(mix).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
    expect(shuffle).not.toHaveBeenCalled();
  });

  it("closes the player page that hides the results before opening the row menu", async () => {
    const { search, token, rows, result } = await radioSearch();
    const events = openPlayerPage();
    const mix = vi.fn((event: Event) => event.preventDefault());
    rows[1]!.querySelector("button")!.addEventListener("click", () => {
      events.push("open row menu");
      document.body.insertAdjacentHTML("beforeend", mixMenu());
      document.querySelector("[aria-label='Start mix'] a")!.addEventListener("click", mix);
    });

    const prepared = await search.prepareRadio(token, result.results[1]!.resultId, 500);

    expect(prepared.ok).toBe(true);
    expect(events).toEqual(["close player page", "open row menu"]);
    if (!prepared.ok) throw new Error(prepared.error);
    expect(prepared.activate().ok).toBe(true);
    expect(mix).toHaveBeenCalledOnce();
  });

  it("asks to close the player page when it offers no close control", async () => {
    const { search, token, rows, result } = await radioSearch();
    openPlayerPage({ withToggle: false });
    const opened = vi.fn();
    rows[0]!.querySelector("button")!.addEventListener("click", opened);

    expect(await search.prepareRadio(token, result.results[0]!.resultId, 500)).toEqual({
      ok: false, code: "user_interaction_required",
      error: "Close the YouTube Music player page, then try Start mix again",
    });
    expect(opened).not.toHaveBeenCalled();
  });

  it("times out without opening a menu when the player page stays open", async () => {
    const { search, token, rows, result } = await radioSearch();
    const events = openPlayerPage({ closes: false });
    rows[0]!.querySelector("button")!.addEventListener("click", () => events.push("open row menu"));

    expect(await search.prepareRadio(token, result.results[0]!.resultId, 120)).toMatchObject({
      ok: false, code: "timeout",
    });
    expect(events).toEqual(["close player page"]);
  });

  it("follows a layout element the site replaces while closing the player page", async () => {
    const { search, token, rows, result } = await radioSearch();
    const events = openPlayerPage({ closes: false });
    const layout = document.querySelector("ytmusic-app-layout")!;
    layout.querySelector(".toggle-player-page-button")!.addEventListener("click", () => {
      layout.replaceWith(document.createElement("ytmusic-app-layout"));
      (document.querySelector("ytmusic-search-page") as HTMLElement).style.visibility = "";
    });
    rows[0]!.querySelector("button")!.addEventListener("click", () => events.push("open row menu"));

    await search.prepareRadio(token, result.results[0]!.resultId, 300);

    expect(events).toEqual(["close player page", "open row menu"]);
  });

  it("reports a changed result when closing the player page re-renders its row", async () => {
    const { search, token, rows, result } = await radioSearch();
    openPlayerPage();
    document.querySelector(".toggle-player-page-button")!.addEventListener("click", () => {
      rows[0]!.replaceWith(rows[0]!.cloneNode(true));
    });

    expect(await search.prepareRadio(token, result.results[0]!.resultId, 300)).toEqual({
      ok: false, code: "stale_result", error: "Search result changed while closing the player page",
    });
  });

  it("says the menu stayed hidden when the player page closed but the row did not reappear", async () => {
    const { search, token, rows, result } = await radioSearch();
    openPlayerPage();
    document.querySelector(".toggle-player-page-button")!.addEventListener("click", () => {
      (rows[0] as HTMLElement).style.visibility = "hidden";
    });

    expect(await search.prepareRadio(token, result.results[0]!.resultId, 120)).toEqual({
      ok: false, code: "timeout",
      error: "The player page closed, but this result's menu stayed hidden; search again, then try Start mix",
    });
  });

  it("keeps reporting a missing menu when no player page hides the results", async () => {
    const { search, token, result } = await radioSearch();
    (document.querySelector("ytmusic-search-page") as HTMLElement).style.visibility = "hidden";

    expect(await search.prepareRadio(token, result.results[0]!.resultId, 500)).toEqual({
      ok: false, code: "unsupported_operation", error: "No available action menu for this result",
    });
  });

  it("stops waiting for the player page when a newer search starts", async () => {
    const { search, token, result } = await radioSearch();
    openPlayerPage({ closes: false });

    const pending = search.prepareRadio(token, result.results[0]!.resultId, 5000);
    search.cancelCurrent();

    expect(await pending).toMatchObject({ ok: false, code: "stale_result" });
  });

  it("refuses an already-open unrelated menu without clicking a row", async () => {
    const { search, token, rows, result } = await radioSearch();
    document.body.insertAdjacentHTML("beforeend", mixMenu());
    const clicked = vi.fn();
    rows[0]!.querySelector("button")!.addEventListener("click", clicked);
    expect(await search.prepareRadio(token, result.results[0]!.resultId, 500)).toMatchObject({
      ok: false, code: "user_interaction_required",
    });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("does not activate stale cached menu content merely becoming visible", async () => {
    const { search, token, rows, result } = await radioSearch();
    document.body.insertAdjacentHTML("beforeend", mixMenu());
    const popup = document.querySelector("ytmusic-menu-popup-renderer") as HTMLElement;
    popup.hidden = true;
    const clicked = vi.fn();
    popup.querySelector("[aria-label='Start mix'] a")!.addEventListener("click", clicked);
    rows[0]!.querySelector("button")!.addEventListener("click", () => { popup.hidden = false; });
    expect(await search.prepareRadio(token, result.results[0]!.resultId, 30)).toMatchObject({
      ok: false, code: "timeout",
    });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("cancels menu preparation when a newer search invalidates its handle", async () => {
    const { search, token, result } = await radioSearch();
    const pending = search.prepareRadio(token, result.results[0]!.resultId, 500);
    search.cancelCurrent();
    expect(await pending).toMatchObject({ ok: false, code: "stale_result" });
  });

  it("rechecks the target link and result immediately before mix activation", async () => {
    const { search, token, rows, result } = await radioSearch();
    rows[0]!.querySelector("button")!.addEventListener("click", () => {
      document.body.insertAdjacentHTML("beforeend", mixMenu());
    });
    const prepared = await search.prepareRadio(token, result.results[0]!.resultId, 500);
    if (!prepared.ok) throw new Error(prepared.error);
    const link = document.querySelector("[aria-label='Start mix'] a")!;
    const clicked = vi.fn();
    link.addEventListener("click", clicked);
    link.setAttribute("href", "watch?playlist=other-mix");
    expect(prepared.activate().ok).toBe(false);
    expect(clicked).not.toHaveBeenCalled();
  });

  it("reports unsupported when a fresh result menu lacks Start mix", async () => {
    const { search, token, rows, result } = await radioSearch();
    rows[0]!.querySelector("button")!.addEventListener("click", () => {
      document.body.insertAdjacentHTML("beforeend", mixMenu().replaceAll("Start mix", "Other action"));
    });
    expect(await search.prepareRadio(token, result.results[0]!.resultId, 30)).toMatchObject({
      ok: false, code: "unsupported_operation",
    });
  });

  it("waits for a progressively rendered mix item and its endpoint", async () => {
    const { search, token, rows, result } = await radioSearch();
    rows[0]!.querySelector("button")!.addEventListener("click", () => {
      document.body.insertAdjacentHTML("beforeend", mixMenu());
      const mix = document.querySelector("[aria-label='Start mix']")!;
      mix.remove();
      setTimeout(() => {
        const link = mix.querySelector("a")!;
        const href = link.getAttribute("href")!;
        link.removeAttribute("href");
        document.querySelector("ytmusic-menu-popup-renderer #items")!.append(mix);
        setTimeout(() => link.setAttribute("href", href), 0);
      }, 0);
    });
    expect(await search.prepareRadio(token, result.results[0]!.resultId, 500)).toMatchObject({
      ok: true, playlistId: "fixture-mix",
    });
  });

  it("does not advertise mixes for a disabled action menu", async () => {
    pageShell();
    const search = new SiteSearch(document);
    const { promise } = search.search("query", 500);
    addRows(1);
    document.querySelector("ytmusic-responsive-list-item-renderer")!.insertAdjacentHTML("beforeend", `
      <ytmusic-menu-renderer><button aria-label="Action menu" aria-disabled="true"></button></ytmusic-menu-renderer>`);
    expect((await promise).results[0]?.radioSupported).toBe(false);
  });
});
