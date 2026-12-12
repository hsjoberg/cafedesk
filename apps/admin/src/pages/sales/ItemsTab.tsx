import { A } from "@solidjs/router";
import { createEffect, createMemo, createSignal, For, on, Show } from "solid-js";
import { api, call, type ItemsReport, type ItemStats } from "../../api/client";
import { rangeLabel } from "../../dates";
import { formatAmount } from "../../money";
import { margin, Swatch, useSales } from "./shared";

/** An item with a cost, and what it made. */
type Costed = ItemStats & { costFils: number; profit: number; pct: number };

/**
 * Where an item stands against the others in its category: selling well is
 * 70% or more of the category's average number sold, the usual rule for
 * menus; a good margin is the category's margin or better. A category with
 * one item with a cost is compared with every item instead.
 */
function board(items: Costed[]) {
  const groups = new Map<string, Costed[]>();
  for (const it of items) groups.set(it.category, [...(groups.get(it.category) ?? []), it]);
  const out = { stars: [] as Costed[], workhorses: [] as Costed[], puzzles: [] as Costed[], dogs: [] as Costed[] };
  for (const [, group] of groups) {
    const peers = group.length > 1 ? group : items;
    const avgQty = peers.reduce((n, i) => n + i.qty, 0) / peers.length;
    const sales = peers.reduce((n, i) => n + i.grossFils, 0);
    const avgPct = sales > 0 ? peers.reduce((n, i) => n + i.profit, 0) / sales : 0;
    for (const it of group) {
      const popular = it.qty >= 0.7 * avgQty;
      const good = it.pct >= avgPct;
      (popular ? (good ? out.stars : out.workhorses) : good ? out.puzzles : out.dogs).push(it);
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.qty - a.qty);
  return out;
}

type SortKey = "qty" | "change" | "gross" | "profit" | "pct";

/** Item by item: how each does, by category, what sold, what didn't, what sells together and the options chosen. */
export function ItemsTab() {
  const s = useSales();
  const [rep, setRep] = createSignal<ItemsReport>();
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  let asked = 0;
  createEffect(
    on([s.from, s.to, s.shopId], async ([from, to, shopId]) => {
      const mine = ++asked;
      setLoading(true);
      try {
        const r = await call(api.GET("/v1/admin/reports/items", { params: { query: { from, to, shopId } } }));
        if (mine === asked) {
          setRep(r);
          setError("");
        }
      } catch (e) {
        if (mine === asked) setError((e as Error).message);
      } finally {
        if (mine === asked) setLoading(false);
      }
    }),
  );

  const costed = createMemo<Costed[]>(() =>
    (rep()?.items ?? [])
      .filter((i) => i.costFils != null && i.grossFils > 0)
      .map((i) => ({ ...i, costFils: i.costFils!, profit: i.grossFils - i.costFils!, pct: (i.grossFils - i.costFils!) / i.grossFils })),
  );
  const belowCost = () => costed().filter((i) => i.profit < 0);
  const quadrants = createMemo(() => board(costed()));
  const uncosted = () => (rep()?.items ?? []).filter((i) => i.costFils == null).length;

  const categories = createMemo(() => {
    const map = new Map<string, { name: string; color: string; qty: number; gross: number; costedGross: number; profit: number; uncosted: number }>();
    for (const it of rep()?.items ?? []) {
      const key = it.category;
      const c = map.get(key) ?? { name: it.category || "Not on the menu", color: it.color, qty: 0, gross: 0, costedGross: 0, profit: 0, uncosted: 0 };
      c.qty += it.qty;
      c.gross += it.grossFils;
      if (it.costFils != null) {
        c.costedGross += it.grossFils;
        c.profit += it.grossFils - it.costFils;
      } else c.uncosted += it.grossFils;
      map.set(key, c);
    }
    return [...map.values()].sort((a, b) => b.gross - a.gross);
  });
  const allGross = () => Math.max(categories().reduce((n, c) => n + c.gross, 0), 1);

  // What sold, sortable.
  const [sort, setSort] = createSignal<{ key: SortKey; down: boolean }>({ key: "gross", down: true });
  const change = (i: ItemStats) => (i.qtyBefore > 0 ? (i.qty - i.qtyBefore) / i.qtyBefore : Infinity);
  const sorted = createMemo(() => {
    const { key, down } = sort();
    const val = (i: ItemStats): number => {
      switch (key) {
        case "qty":
          return i.qty;
        case "change":
          return change(i);
        case "gross":
          return i.grossFils;
        case "profit":
          return i.costFils == null ? -Infinity : i.grossFils - i.costFils;
        case "pct":
          return i.costFils == null || !i.grossFils ? -Infinity : (i.grossFils - i.costFils) / i.grossFils;
      }
    };
    const list = [...(rep()?.items ?? [])];
    // Items without a cost go last whichever way profit or margin is sorted.
    return list.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va === vb) return b.grossFils - a.grossFils;
      if (va === -Infinity) return 1;
      if (vb === -Infinity) return -1;
      return down ? vb - va : va - vb;
    });
  });
  const [allItems, setAllItems] = createSignal(false);
  const shown = () => (allItems() ? sorted() : sorted().slice(0, 15));
  const sortBy = (key: SortKey) => setSort((cur) => ({ key, down: cur.key === key ? !cur.down : true }));

  const ordersOf = createMemo(() => new Map((rep()?.items ?? []).map((i) => [i.itemId, i.orders])));
  const [allPairs, setAllPairs] = createSignal(false);
  const pairs = () => (allPairs() ? rep()?.pairs ?? [] : (rep()?.pairs ?? []).slice(0, 8));

  const optionGroups = createMemo(() => {
    const groups: { name: string; total: number; options: ItemsReport["options"] }[] = [];
    for (const o of rep()?.options ?? []) {
      let g = groups.find((x) => x.name === o.group);
      if (!g) groups.push((g = { name: o.group, total: 0, options: [] }));
      g.total += o.qty;
      g.options.push(o);
    }
    return groups;
  });

  const notSold = createMemo(() => {
    const groups: { name: string; color: string; items: string[] }[] = [];
    for (const it of rep()?.notSold ?? []) {
      let g = groups.find((x) => x.name === it.category);
      if (!g) groups.push((g = { name: it.category, color: it.color, items: [] }));
      g.items.push(it.name);
    }
    return groups;
  });

  const Head = (p: { key: SortKey; label: string }) => (
    <th scope="col" class="n" aria-sort={sort().key === p.key ? (sort().down ? "descending" : "ascending") : undefined}>
      <button type="button" class="sort" onClick={() => sortBy(p.key)}>
        {p.label}
        <span class="sort-mark" aria-hidden="true">
          {sort().key === p.key ? (sort().down ? "▾" : "▴") : ""}
        </span>
      </button>
    </th>
  );

  return (
    <>
      <Show when={error()}>
        <p class="banner" role="alert">{error()}</p>
      </Show>
      <Show when={rep()} fallback={<Show when={!error()}><p class="loading">Adding up the items.</p></Show>}>
        {(r) => (
          <div class="report" classList={{ stale: loading() }} aria-busy={loading()}>
            <Show when={belowCost().length}>
              <div class="notice stack" role="note">
                <p>
                  <strong>
                    {belowCost().length === 1 ? "1 item sold for less than it cost" : `${belowCost().length} items sold for less than they cost`}
                  </strong>
                </p>
                <ul class="below-cost">
                  <For each={belowCost()}>
                    {(it) => (
                      <li>
                        {it.name}: sold for {formatAmount(it.grossFils)}, cost {formatAmount(it.costFils)}
                      </li>
                    )}
                  </For>
                </ul>
                <p class="meta">Raise the price on <A href="/menu">Menu</A>, or check the recipe on <A href="/recipes">Recipes</A>.</p>
              </div>
            </Show>

            <Show
              when={r().items.length}
              fallback={
                <section class="panel">
                  <h2>Items</h2>
                  <p class="empty">Nothing sold on {s.oneDay() ? "this day" : "these dates"}.</p>
                </section>
              }
            >
              <section class="panel">
                <h2>How each item does</h2>
                <Show
                  when={costed().length >= 2}
                  fallback={
                    <p class="empty">
                      Give items their cost on <A href="/menu">Menu</A> or <A href="/recipes">Recipes</A> to see which earn
                      the most.
                    </p>
                  }
                >
                  <p class="meta">
                    Each item against the others in its category: how many sold, and the share of its price it keeps after
                    what it costs.
                  </p>
                  <div class="board">
                    <Quadrant title="Sells well, good margin" note="Keep them as they are." items={quadrants().stars} />
                    <Quadrant
                      title="Sells well, low margin"
                      note="Many are sold, so a small price rise or a cheaper ingredient adds up quickly."
                      items={quadrants().workhorses}
                      act
                    />
                    <Quadrant
                      title="Sells less, good margin"
                      note="Worth putting forward: by the counter, or offered with a drink."
                      items={quadrants().puzzles}
                    />
                    <Quadrant title="Sells less, low margin" note="Check whether they are worth keeping." items={quadrants().dogs} />
                  </div>
                  <p class="meta">
                    Selling well is at least 70% of the category's average number sold. A good margin is the category's
                    margin or better.
                    <Show when={uncosted()}>
                      {" "}
                      {uncosted() === 1 ? "1 item has" : `${uncosted()} items have`} no cost yet, so isn't here.
                    </Show>
                  </p>
                </Show>
              </section>

              <section class="panel">
                <h2>By category</h2>
                <div class="table-wrap">
                  <table class="table items">
                    <thead>
                      <tr>
                        <th scope="col">Category</th>
                        <th scope="col" class="bar-cell">
                          <span class="visually-hidden">Share of sales</span>
                        </th>
                        <th scope="col" class="n">Share</th>
                        <th scope="col" class="n">Sold</th>
                        <th scope="col" class="n">Sales</th>
                        <th scope="col" class="n">Profit</th>
                        <th scope="col" class="n">Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={categories()}>
                        {(c) => (
                          <tr>
                            <th scope="row">
                              <span class="with-swatch">
                                <Swatch color={c.color} />
                                {c.name}
                              </span>
                            </th>
                            <td class="bar-cell" aria-hidden="true">
                              <span class="meter" style={{ width: `${(c.gross / allGross()) * 100}%` }} />
                            </td>
                            <td class="n">{Math.round((c.gross / allGross()) * 100)}%</td>
                            <td class="n">{c.qty}</td>
                            <td class="n">{formatAmount(c.gross)}</td>
                            <Show when={c.costedGross > 0} fallback={<td class="n muted" colspan="2">No cost</td>}>
                              <td class="n">{formatAmount(c.profit)}</td>
                              <td class="n">
                                {margin(c.profit, c.costedGross)}
                                <Show when={c.uncosted > 0}>
                                  <span class="muted">*</span>
                                </Show>
                              </td>
                            </Show>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
                <Show when={categories().some((c) => c.uncosted > 0 && c.costedGross > 0)}>
                  <p class="meta">* Only the items with a cost.</p>
                </Show>
              </section>

              <section class="panel">
                <h2>What sold</h2>
                <div class="table-wrap">
                  <table class="table items sortable">
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <Head key="qty" label="Sold" />
                        <Head key="change" label="Change" />
                        <Head key="gross" label="Sales" />
                        <Head key="profit" label="Profit" />
                        <Head key="pct" label="Margin" />
                      </tr>
                    </thead>
                    <tbody>
                      <For each={shown()}>
                        {(it) => (
                          <tr>
                            <th scope="row">
                              <span class="with-swatch">
                                <Swatch color={it.color} />
                                {it.name}
                              </span>
                            </th>
                            <td class="n">{it.qty}</td>
                            <td class="n">
                              <Change now={it.qty} before={it.qtyBefore} />
                            </td>
                            <td class="n">{formatAmount(it.grossFils)}</td>
                            <Show when={it.costFils != null} fallback={<td class="n muted" colspan="2">No cost</td>}>
                              <td class="n" classList={{ short: it.grossFils < it.costFils! }}>
                                {formatAmount(it.grossFils - it.costFils!)}
                              </td>
                              <td class="n">{margin(it.grossFils - it.costFils!, it.grossFils)}</td>
                            </Show>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
                <Show when={r().items.length > 15}>
                  <button type="button" class="btn btn-plain btn-small" onClick={() => setAllItems(!allItems())}>
                    {allItems() ? "Show the first 15" : `Show all ${r().items.length}`}
                  </button>
                </Show>
                <p class="meta">
                  Before refunds. Change is against {rangeLabel(r().beforeFrom, r().beforeTo, s.today())}. Click a heading to
                  sort by it.
                </p>
              </section>

              <section class="panel">
                <h2>Bought together</h2>
                <Show
                  when={r().pairs.length}
                  fallback={<p class="empty">No two items were in the same order more than once on these dates.</p>}
                >
                  <div class="table-wrap">
                    <table class="table items">
                      <thead>
                        <tr>
                          <th scope="col">Items</th>
                          <th scope="col" class="n">Orders with both</th>
                          <th scope="col">How often</th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={pairs()}>
                          {(p) => {
                            // Of the two, the one in fewer orders: how often the other came with it.
                            const a = () => ordersOf().get(p.a) ?? 0;
                            const b = () => ordersOf().get(p.b) ?? 0;
                            const fewer = () => (a() <= b() ? { name: p.aName, n: a() } : { name: p.bName, n: b() });
                            return (
                              <tr>
                                <th scope="row">
                                  {p.aName} and {p.bName}
                                </th>
                                <td class="n">{p.orders}</td>
                                <td class="who">
                                  <Show when={fewer().n > 0}>
                                    In {Math.round((p.orders / fewer().n) * 100)}% of the orders with {fewer().name}
                                  </Show>
                                </td>
                              </tr>
                            );
                          }}
                        </For>
                      </tbody>
                    </table>
                  </div>
                  <Show when={r().pairs.length > 8}>
                    <button type="button" class="btn btn-plain btn-small" onClick={() => setAllPairs(!allPairs())}>
                      {allPairs() ? "Show the first 8" : `Show all ${r().pairs.length}`}
                    </button>
                  </Show>
                  <p class="meta">Pairs that sell together often can make a combo, or a suggestion at the counter.</p>
                </Show>
              </section>

              <Show when={optionGroups().length}>
                <section class="panel">
                  <h2>Options chosen</h2>
                  <div class="table-wrap">
                    <table class="table items">
                      <thead>
                        <tr>
                          <th scope="col">Option</th>
                          <th scope="col" class="bar-cell">
                            <span class="visually-hidden">Share of its group</span>
                          </th>
                          <th scope="col" class="n">Items</th>
                          <th scope="col" class="n">Share</th>
                          <th scope="col" class="n">Added to sales</th>
                        </tr>
                      </thead>
                      <For each={optionGroups()}>
                        {(g) => (
                          <tbody>
                            <tr class="group-row">
                              <th scope="rowgroup" colspan="5">
                                {g.name}
                              </th>
                            </tr>
                            <For each={g.options}>
                              {(o) => (
                                <tr>
                                  <th scope="row">{o.name}</th>
                                  <td class="bar-cell" aria-hidden="true">
                                    <span class="meter" style={{ width: `${(o.qty / Math.max(g.total, 1)) * 100}%` }} />
                                  </td>
                                  <td class="n">{o.qty}</td>
                                  <td class="n">{Math.round((o.qty / Math.max(g.total, 1)) * 100)}%</td>
                                  <td class="n">{o.extraFils ? formatAmount(o.extraFils) : ""}</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        )}
                      </For>
                    </table>
                  </div>
                </section>
              </Show>
            </Show>

            <section class="panel">
              <h2>Didn't sell</h2>
              <Show
                when={notSold().length}
                fallback={<p class="empty">Everything on the menu sold at least once on these dates.</p>}
              >
                <p class="meta">On the menu, but not sold once on {s.oneDay() ? "this day" : "these dates"}.</p>
                <div class="not-sold">
                  <For each={notSold()}>
                    {(g) => (
                      <div>
                        <h3 class="with-swatch">
                          <Swatch color={g.color} />
                          {g.name}
                        </h3>
                        <p>{g.items.join(", ")}</p>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </section>
          </div>
        )}
      </Show>
    </>
  );
}

function Quadrant(props: { title: string; note: string; items: Costed[]; act?: boolean }) {
  return (
    <div class="quadrant" classList={{ act: props.act }}>
      <h3>{props.title}</h3>
      <p class="meta">{props.note}</p>
      <Show when={props.items.length} fallback={<p class="none">None</p>}>
        <ul>
          <For each={props.items}>
            {(it) => (
              <li>
                <Swatch color={it.color} />
                <span class="q-name">{it.name}</span>
                <span class="q-figures">
                  {it.qty} sold, {Math.round(it.pct * 100)}%
                </span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

/** How many sold against the days before: "+12%", "−8%", or "New". */
function Change(props: { now: number; before: number }) {
  return (
    <Show when={props.before > 0} fallback={<span class="muted">New</span>}>
      {(() => {
        const pct = Math.round(((props.now - props.before) / props.before) * 100);
        return pct === 0 ? <span class="muted">Same</span> : <span>{pct > 0 ? `+${pct}%` : `−${-pct}%`}</span>;
      })()}
    </Show>
  );
}
