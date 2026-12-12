import { createMemo, createSignal, For, Index, Show } from "solid-js";
import { ColumnChart, type Column } from "../../components/ColumnChart";
import { addDays, daysBetween } from "../../dates";
import { currencyCode, formatAmount } from "../../money";
import { hourName, orders, useSales } from "./shared";

/** Monday to Sunday, as the API numbers them: 1 to 7. */
const weekdays = [1, 2, 3, 4, 5, 6, 7];
const dayName = (wd: number, style: "long" | "short" = "long") =>
  new Date(Date.UTC(2024, 0, wd)).toLocaleDateString(undefined, { weekday: style, timeZone: "UTC" }); // 1 Jan 2024 was a Monday
/** "6 AM" or "6", as the clock reads in the browser's language. */
const shortHour = (h: number) => hourName(h).replace(/:00/, "");
const hours = (h: number) => `${hourName(h)} to ${hourName((h + 1) % 24)}`;
const avg = (n: number) => (n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""));

/** The weekday of a business date, 1 for Monday to 7 for Sunday. */
const isoWeekday = (date: string) => ((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7) + 1;

/** When the shop is busy: each weekday hour by hour, and the hours of the clock over the whole range. */
export function TimesTab() {
  const s = useSales();

  // How many of each weekday the range has, to average over.
  const counts = createMemo(() => {
    const c = new Map<number, number>();
    const n = daysBetween(s.from(), s.to());
    for (let i = 0; i < n; i++) {
      const wd = isoWeekday(addDays(s.from(), i));
      c.set(wd, (c.get(wd) ?? 0) + 1);
    }
    return c;
  });

  const grid = createMemo(() => {
    const r = s.report();
    if (!r || !r.weekHours.length) return null;
    const cells = new Map(r.weekHours.map((w) => [`${w.weekday}-${w.hour}`, w]));
    // The hours run from the first after the longest quiet stretch, so a
    // shop open past midnight reads 6 am to 2 am, not midnight first.
    const busy = [...new Set(r.weekHours.map((w) => w.hour))].sort((a, b) => a - b);
    let start = busy[0]!;
    let gap = -1;
    busy.forEach((h, i) => {
      const next = busy[(i + 1) % busy.length]!;
      const g = (next - h + 24) % 24 || 24;
      if (g > gap) {
        gap = g;
        start = next;
      }
    });
    const span = 24 - gap + 1;
    const cols = Array.from({ length: Math.min(24, span) }, (_, i) => (start + i) % 24);
    const rows = weekdays.filter((wd) => (counts().get(wd) ?? 0) > 0);
    const value = (wd: number, h: number) => (cells.get(`${wd}-${h}`)?.orders ?? 0) / (counts().get(wd) ?? 1);
    let max = 0;
    let peak = { wd: rows[0] ?? 1, h: cols[0] ?? 0 };
    for (const wd of rows) {
      for (const h of cols) {
        const v = value(wd, h);
        if (v > max) {
          max = v;
          peak = { wd, h };
        }
      }
    }
    const level = (v: number) => (v <= 0 ? 0 : 1 + Math.min(4, Math.floor((v / max) * 5 - 1e-9)));
    return { cells, cols, rows, value, max, peak, level };
  });

  const [focus, setFocus] = createSignal<{ wd: number; h: number } | null>(null);
  const readout = () => {
    const g = grid();
    if (!g) return "";
    const at = focus() ?? g.peak;
    const many = (counts().get(at.wd) ?? 0) > 1;
    const cell = g.cells.get(`${at.wd}-${at.h}`);
    const v = g.value(at.wd, at.h);
    const day = many ? `${dayName(at.wd)}s` : dayName(at.wd);
    const what = !cell
      ? "no orders"
      : many
        ? `${avg(v)} orders on average, ${currencyCode()} ${formatAmount(Math.round(cell.grossFils / (counts().get(at.wd) ?? 1)))}`
        : `${orders(cell.orders)}, ${currencyCode()} ${formatAmount(cell.grossFils)}`;
    return `${focus() ? "" : "Busiest: "}${day}, ${hours(at.h)}: ${what}.`;
  };
  const [asTable, setAsTable] = createSignal(false);

  const columns = createMemo<Column[]>(() => {
    const r = s.report();
    if (!r) return [];
    const busy = r.hours.filter((h) => h.orders > 0).map((h) => h.hour);
    if (!busy.length) return [];
    const first = Math.max(0, Math.min(...busy) - 1);
    const last = Math.min(23, Math.max(...busy) + 1);
    return r.hours.slice(first, last + 1).map((h) => ({
      label: hours(h.hour),
      tick: hourName(h.hour),
      value: h.grossFils,
      detail: orders(h.orders),
    }));
  });

  return (
    <Show when={s.report()}>
      {(r) => (
        <div class="report" classList={{ stale: s.loading() }} aria-busy={s.loading()}>
          <Show
            when={grid()}
            fallback={
              <section class="panel">
                <h2>Busy times</h2>
                <p class="empty">No sales on {s.oneDay() ? "this day" : "these dates"}. Choose more days to see the busy times.</p>
              </section>
            }
          >
            {(g) => (
              <section class="panel">
                <div class="panel-head">
                  <h2>Busy times</h2>
                </div>
                <p class="meta">
                  Orders in each hour of each {[...counts().values()].some((c) => c > 1) ? "weekday, on average" : "day"}.
                  The darker, the busier: a guide to when two people are needed at the counter.
                </p>
                <p class="readout" aria-live="polite">
                  {readout()}
                </p>
                <Show
                  when={!asTable()}
                  fallback={
                    <div class="table-wrap">
                      <table class="table week-table">
                        <thead>
                          <tr>
                            <th scope="col">Day</th>
                            <For each={g().cols}>{(h) => <th scope="col" class="n">{shortHour(h)}</th>}</For>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={g().rows}>
                            {(wd) => (
                              <tr>
                                <th scope="row">{dayName(wd, "short")}</th>
                                <For each={g().cols}>
                                  {(h) => <td class="n">{g().value(wd, h) ? avg(g().value(wd, h)) : ""}</td>}
                                </For>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>
                  }
                >
                  <div class="week" style={{ "--cols": g().cols.length }} aria-hidden="true" onPointerLeave={() => setFocus(null)}>
                    <For each={g().rows}>
                      {(wd) => (
                        <>
                          <span class="week-day">{dayName(wd, "short")}</span>
                          <Index each={g().cols}>
                            {(h) => (
                              <span
                                class={`heat heat-${g().level(g().value(wd, h()))}`}
                                classList={{ on: focus()?.wd === wd && focus()?.h === h() }}
                                onPointerEnter={() => setFocus({ wd, h: h() })}
                              />
                            )}
                          </Index>
                        </>
                      )}
                    </For>
                    <span />
                    <Index each={g().cols}>
                      {(h, i) => <span class="week-hour">{i % 3 === 0 ? shortHour(h()) : ""}</span>}
                    </Index>
                  </div>
                  <div class="heat-key" aria-hidden="true">
                    <span>No orders</span>
                    <span class="heat heat-0" />
                    <span class="gap">Fewer</span>
                    <For each={[1, 2, 3, 4, 5]}>{(l) => <span class={`heat heat-${l}`} />}</For>
                    <span>More, up to {avg(g().max)} an hour</span>
                  </div>
                </Show>
                <button type="button" class="btn btn-plain btn-small" onClick={() => setAsTable(!asTable())}>
                  {asTable() ? "Show as a grid" : "Show as a table"}
                </button>
              </section>
            )}
          </Show>

          <Show when={r().totals.orders > 0}>
            <section class="panel">
              <h2>Sales by hour</h2>
              <Show when={!s.oneDay()}>
                <p class="meta">Each hour of the clock, added up over the {daysBetween(s.from(), s.to())} days.</p>
              </Show>
              <ColumnChart columns={columns()} label="Sales by hour" />
            </section>
          </Show>
        </div>
      )}
    </Show>
  );
}
