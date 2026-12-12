import { A, useLocation, useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { ColumnChart, type Column } from "../../components/ColumnChart";
import { OrdersPanel } from "../../components/OrdersPanel";
import { addDays, daysBetween, longDate, monthName, rangeLabel, shortDate, shortMonth, weekStart } from "../../dates";
import { formatAmount } from "../../money";
import { hourName, margin, orders, useSales } from "./shared";

type Group = "day" | "week" | "month";

/** Days added up: a week or a month of them. */
type Bucket = {
  first: string;
  last: string;
  days: number;
  orders: number;
  gross: number;
  cost: number;
  profit: number;
  uncosted: number;
};

/** Whether a bucket covers its whole week or month, or only part of it. */
const whole = (b: Bucket, by: Group) =>
  by === "week" ? b.days === 7 : b.first.slice(8) === "01" && addDays(b.last, 1).slice(8) === "01";

const pct = (now: number, before: number) => {
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? "Same" : p > 0 ? `+${p}%` : `\u2212${-p}%`;
};

/** The first tab: sales or profit day by day, the top sellers, and the orders. */
export function OverviewTab() {
  const s = useSales();
  const location = useLocation();
  const [params, setParams] = useSearchParams<{ show?: string; by?: string }>();
  const hasCost = () => (s.report()?.totals.costFils ?? 0) > 0;
  const profit = () => !s.oneDay() && hasCost() && params.show === "profit";

  // Day by day, week by week or month by month: months for a range over
  // two months, unless another is chosen.
  const span = () => daysBetween(s.from(), s.to());
  const canWeek = () => span() >= 14;
  const canMonth = () => s.from().slice(0, 7) !== s.to().slice(0, 7);
  const by = (): Group => {
    if (params.by === "month" && canMonth()) return "month";
    if (params.by === "week" && canWeek()) return "week";
    if (params.by === "day") return "day";
    return span() > 62 && canMonth() ? "month" : "day";
  };
  const title = () =>
    s.oneDay() ? "Sales by hour" : `${profit() ? "Profit" : "Sales"} by ${by()}`;

  const group = (g: Group): Bucket[] => {
    const out: Bucket[] = [];
    for (const d of s.report()?.days ?? []) {
      const key = g === "day" ? d.date : g === "week" ? weekStart(d.date) : d.date.slice(0, 7);
      let b = out[out.length - 1];
      const bKey = b && (g === "day" ? b.first : g === "week" ? weekStart(b.first) : b.first.slice(0, 7));
      if (!b || bKey !== key) {
        b = { first: d.date, last: d.date, days: 0, orders: 0, gross: 0, cost: 0, profit: 0, uncosted: 0 };
        out.push(b);
      }
      b.last = d.date;
      b.days++;
      b.orders += d.orders;
      b.gross += d.grossFils;
      b.cost += d.costFils;
      b.profit += d.profitFils;
      b.uncosted += d.uncostedFils;
    }
    return out;
  };
  const months = createMemo(() => (canMonth() ? group("month") : []));
  /** The weeks or months only partly in the dates, which their columns undersell. */
  const partial = () => {
    const g = by();
    if (g === "day") return "";
    const parts = group(g).filter((b) => !whole(b, g));
    if (!parts.length) return "";
    const name = (b: Bucket) => (g === "week" ? `The week of ${shortDate(b.first)}` : monthName(b.first, s.today()));
    const days = (b: Bucket) => (b.days === 1 ? "1 day" : `${b.days} days`);
    return parts.map((b) => `${name(b)} has only ${days(b)} in these dates.`).join(" ");
  };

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
    const g = by();
    return group(g).map((b) => {
      const part = g !== "day" && !whole(b, g);
      return {
        label:
          g === "day"
            ? longDate(b.first, s.today())
            : g === "week"
              ? `Week of ${shortDate(b.first)}${part ? `, ${b.days === 1 ? "1 day" : `${b.days} days`} of it` : ""}`
              : `${monthName(b.first, s.today())}${part ? `, ${rangeLabel(b.first, b.last, s.today())}` : ""}`,
        tick: g === "day" ? String(Number(b.first.slice(8))) : g === "week" ? shortDate(b.first) : shortMonth(b.first),
        value: profit() ? b.profit : b.gross,
        detail: profit()
          ? b.uncosted > 0
            ? `Leaves out ${formatAmount(b.uncosted)} without a cost`
            : `On ${formatAmount(b.gross)} of sales`
          : orders(b.orders),
      };
    });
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
              <Show when={canWeek() || canMonth()}>
                <div class="segmented" role="group" aria-label="Group by">
                  <button type="button" aria-pressed={by() === "day"} onClick={() => setParams({ by: "day" })}>
                    Days
                  </button>
                  <Show when={canWeek()}>
                    <button type="button" aria-pressed={by() === "week"} onClick={() => setParams({ by: "week" })}>
                      Weeks
                    </button>
                  </Show>
                  <Show when={canMonth()}>
                    <button type="button" aria-pressed={by() === "month"} onClick={() => setParams({ by: "month" })}>
                      Months
                    </button>
                  </Show>
                </div>
              </Show>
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
            <Show when={by() !== "day" && partial()}>
              <p class="meta">
                {partial()} {by() === "month" ? "Month by month, below, compares the months by their sales a day." : ""}
              </p>
            </Show>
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
                      <th scope="col">{s.oneDay() ? "Hour" : by() === "day" ? "Day" : by() === "week" ? "Week" : "Month"}</th>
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

          <Show when={months().length > 1}>
            <section class="panel">
              <h2>Month by month</h2>
              <div class="table-wrap">
                <table class="table">
                  <thead>
                    <tr>
                      <th scope="col">Month</th>
                      <th scope="col" class="n">Orders</th>
                      <th scope="col" class="n">Sales</th>
                      <th scope="col" class="n">A day</th>
                      <th scope="col" class="n">Change</th>
                      <Show when={hasCost()}>
                        <th scope="col" class="n">Profit</th>
                        <th scope="col" class="n">Margin</th>
                      </Show>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={months()}>
                      {(m, i) => {
                        const before = () => months()[i() - 1];
                        return (
                          <tr>
                            <th scope="row">
                              {monthName(m.first, s.today())}
                              <Show when={!whole(m, "month")}>
                                <span class="muted">, {m.days === 1 ? "1 day" : `${m.days} days`}</span>
                              </Show>
                            </th>
                            <td class="n">{m.orders}</td>
                            <td class="n">{formatAmount(m.gross)}</td>
                            <td class="n">{formatAmount(Math.round(m.gross / m.days))}</td>
                            <td class="n">
                              <Show when={before() && before()!.gross > 0} fallback={<span class="muted"></span>}>
                                {pct(m.gross / m.days, before()!.gross / before()!.days)}
                              </Show>
                            </td>
                            <Show when={hasCost()}>
                              <td class="n">{m.cost > 0 ? formatAmount(m.profit) : ""}</td>
                              <td class="n">{m.cost > 0 ? margin(m.profit, m.profit + m.cost) : ""}</td>
                            </Show>
                          </tr>
                        );
                      }}
                    </For>
                  </tbody>
                </table>
              </div>
              <p class="meta">
                A day is the month's sales over its days in these dates, so a month still running, or only partly in them,
                compares fairly. Change is a day's sales against the month before.
                <Show when={hasCost()}> Profit is after what the items cost and after refunds; items without a cost are left out.</Show>
              </p>
            </section>
          </Show>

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
