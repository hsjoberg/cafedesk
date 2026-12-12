import { A, useLocation, useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { ColumnChart, type Column } from "../../components/ColumnChart";
import { OrdersPanel } from "../../components/OrdersPanel";
import { daysBetween, longDate } from "../../dates";
import { formatAmount } from "../../money";
import { hourName, orders, useSales } from "./shared";

/** The first tab: sales or profit day by day, the top sellers, and the orders. */
export function OverviewTab() {
  const s = useSales();
  const location = useLocation();
  const [params, setParams] = useSearchParams<{ show?: string }>();
  const hasCost = () => (s.report()?.totals.costFils ?? 0) > 0;
  const profit = () => !s.oneDay() && hasCost() && params.show === "profit";
  const title = () => (s.oneDay() ? "Sales by hour" : profit() ? "Profit by day" : "Sales by day");

  const columns = createMemo<Column[]>(() => {
    const r = s.report();
    if (!r) return [];
    if (s.oneDay()) {
      const busy = r.hours.filter((h) => h.orders > 0).map((h) => h.hour);
      if (!busy.length) return [];
      const first = Math.max(0, Math.min(...busy) - 1);
      const last = Math.min(23, Math.max(...busy) + 1);
      return r.hours.slice(first, last + 1).map((h) => ({
        label: `${hourName(h.hour)} to ${hourName((h.hour + 1) % 24)}`,
        tick: hourName(h.hour),
        value: h.grossFils,
        detail: orders(h.orders),
      }));
    }
    return r.days.map((d) => ({
      label: longDate(d.date, s.today()),
      tick: String(Number(d.date.slice(8))),
      value: profit() ? d.profitFils : d.grossFils,
      detail: profit()
        ? d.uncostedFils > 0
          ? `Leaves out ${formatAmount(d.uncostedFils)} without a cost`
          : `On ${formatAmount(d.grossFils)} of sales`
        : orders(d.orders),
    }));
  });

  const [asTable, setAsTable] = createSignal(false);
  const top = () => (s.report()?.items ?? []).slice(0, 5);
  const topItem = () => Math.max(...top().map((i) => i.grossFils), 1);

  return (
    <Show when={s.report()}>
      {(r) => (
        <div class="report" classList={{ stale: s.loading() }} aria-busy={s.loading()}>
          <section class="panel">
            <div class="panel-head">
              <h2>{title()}</h2>
              <span class="spacer" />
              <Show when={!s.oneDay() && hasCost()}>
                <div class="segmented" role="group" aria-label="Show">
                  <button type="button" aria-pressed={!profit()} onClick={() => setParams({ show: undefined })}>
                    Sales
                  </button>
                  <button type="button" aria-pressed={profit()} onClick={() => setParams({ show: "profit" })}>
                    Profit
                  </button>
                </div>
              </Show>
            </div>
            <Show when={profit()}>
              <p class="meta">
                Sales less what they cost when sold, and less refunds. Items without a cost are left out: give them one on{" "}
                <A href="/menu">Menu</A> or <A href="/recipes">Recipes</A>.
              </p>
            </Show>
            <Show
              when={r().totals.orders > 0}
              fallback={
                <p class="empty">
                  No sales on {s.oneDay() ? "this day" : "these dates"}. Tills send their sales whenever they are online.
                </p>
              }
            >
              <Show when={asTable()} fallback={<ColumnChart columns={columns()} label={title()} />}>
                <table class="table">
                  <thead>
                    <tr>
                      <th scope="col">{s.oneDay() ? "Hour" : "Day"}</th>
                      <th scope="col">{profit() ? "" : "Orders"}</th>
                      <th scope="col" class="n">{profit() ? "Profit" : "Sales"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={columns()}>
                      {(c) => (
                        <tr>
                          <th scope="row">{c.label}</th>
                          <td class="who">{profit() ? c.detail : c.detail.replace(/ orders?$/, "")}</td>
                          <td class="n">{formatAmount(c.value)}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </Show>
              <button type="button" class="btn btn-plain btn-small" onClick={() => setAsTable(!asTable())}>
                {asTable() ? "Show as a chart" : "Show as a table"}
              </button>
            </Show>
          </section>

          <Show when={top().length}>
            <section class="panel">
              <div class="panel-head">
                <h2>Top sellers</h2>
              </div>
              <table class="table items">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" class="bar-cell">
                      <span class="visually-hidden">Share</span>
                    </th>
                    <th scope="col" class="n">Sold</th>
                    <th scope="col" class="n">Sales</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={top()}>
                    {(it) => (
                      <tr>
                        <th scope="row">{it.name}</th>
                        <td class="bar-cell" aria-hidden="true">
                          <span class="meter" style={{ width: `${(it.grossFils / topItem()) * 100}%` }} />
                        </td>
                        <td class="n">{it.qty}</td>
                        <td class="n">{formatAmount(it.grossFils)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
              <p class="meta">
                <A href={`/sales/items${location.search}`}>Items</A> has every item, with its profit, what sells together,
                and what didn't sell.
              </p>
            </section>
          </Show>

          <Show when={daysBetween(s.from(), s.to()) <= 31}>
            <OrdersPanel from={s.from()} to={s.to()} shopId={s.shopId()} timeZone={s.timeZone()} oneDay={s.oneDay()} />
          </Show>
        </div>
      )}
    </Show>
  );
}
