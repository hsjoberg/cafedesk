import { A, useLocation, useSearchParams, type RouteSectionProps } from "@solidjs/router";
import { createEffect, createSignal, For, on, onMount, Show } from "solid-js";
import { api, call, type SalesReport, type Terminal } from "../api/client";
import { OverdueInvoices } from "../components/Overdue";
import { VatNotice } from "../components/VatNotice";
import { addDays, daysBetween, isDate, presets, rangeLabel, todayIn } from "../dates";
import { currencyCode, formatAmount } from "../money";
import { me } from "../state";
import { margin, orders, SalesContext } from "./sales/shared";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** A till is behind when it hasn't been in touch for this long. */
const staleAfter = 15 * 60_000;
/**
 * What share of the takings was paid one way, against the other: " (38%)".
 * Rounded so cash and card add up to 100%; a sliver isn't shown as none.
 */
function paidShare(part: number, other: number): string {
  const whole = part + other;
  if (whole <= 0 || part <= 0) return "";
  if (other <= 0) return " (100%)";
  // The smaller side is rounded and the larger gets the rest, so the two add to 100.
  const small = Math.round((Math.min(part, other) / whole) * 100);
  if (small <= 0) return part < other ? " (under 1%)" : " (over 99%)";
  return ` (${part <= other ? small : 100 - small}%)`;
}

/** What a range is compared with: as many days just before, or for one day the same weekday a week before. */
function beforeRange(from: string, to: string): [string, string] {
  if (from === to) return [addDays(from, -7), addDays(from, -7)];
  const n = daysBetween(from, to);
  return [addDays(from, -n), addDays(from, -1)];
}

/** The Sales tabs, each at its own address under /sales. */
const tabs = [
  { path: "", label: "Overview" },
  { path: "/items", label: "Items" },
  { path: "/times", label: "Busy times" },
  { path: "/cash", label: "Cash" },
  { path: "/staff", label: "Staff and tills" },
];

/**
 * Sales: what the shops took, item by item, hour by hour, and whether the
 * cash adds up. The dates and the slip of totals are the same on every tab.
 */
export function SalesPage(props: RouteSectionProps) {
  const location = useLocation();
  const [params, setParams] = useSearchParams<{ from?: string; to?: string; shop?: string }>();
  const shops = () => me()?.shops ?? [];
  const shop = () => shops().find((s) => s.id === params.shop);
  const timeZone = () => (shop() ?? shops()[0])?.timezone ?? "Asia/Dubai";
  const today = () => todayIn(timeZone());

  const from = () => (isDate(params.from) ? params.from : today());
  const to = () => (isDate(params.to) && params.to >= from() ? params.to : from() > today() ? from() : today());
  const oneDay = () => from() === to();
  const preset = () => presets.find((p) => {
    const [f, t] = p.range(today());
    return f === from() && t === to();
  });
  const tooLong = () => daysBetween(from(), to()) > 366;

  const [report, setReport] = createSignal<SalesReport>();
  const [before, setBefore] = createSignal<SalesReport>();
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [tills, setTills] = createSignal<Terminal[]>([]);
  let asked = 0;
  createEffect(
    on([from, to, () => params.shop], async ([f, t, s]) => {
      if (daysBetween(f, t) > 366) return;
      const mine = ++asked;
      setLoading(true);
      const shopId = shop() ? s : undefined;
      // To compare with, not waited for: as many days just before, or for
      // one day the same weekday a week before.
      const [bf, bt] = beforeRange(f, t);
      setBefore(undefined);
      call(api.GET("/v1/admin/reports/sales", { params: { query: { from: bf, to: bt, shopId } } }))
        .then((r) => mine === asked && setBefore(r))
        .catch(() => {});
      try {
        const r = await call(api.GET("/v1/admin/reports/sales", { params: { query: { from: f, to: t, shopId } } }));
        if (mine === asked) {
          setReport(r);
          setError("");
        }
      } catch (e) {
        if (mine === asked) setError((e as Error).message);
      } finally {
        if (mine === asked) setLoading(false);
      }
    }),
  );
  onMount(async () => {
    try {
      setTills(await call(api.GET("/v1/admin/terminals")));
    } catch {
      // Only for the note on tills that are behind.
    }
  });
  const behind = () =>
    tills().filter(
      (t) =>
        t.status === "paired" &&
        (!shop() || t.shopId === shop()!.id) &&
        (!t.lastSeenAt || Date.now() - Date.parse(t.lastSeenAt) > staleAfter),
    );

  const pick = (range: [string, string]) => setParams({ from: range[0], to: range[1] });
  const setFrom = (v: string) => {
    if (!isDate(v)) return;
    setParams({ from: v, to: to() < v ? v : to() });
  };
  const setTo = (v: string) => {
    if (!isDate(v)) return;
    setParams({ to: v, from: from() > v ? v : from() });
  };

  const shortCount = () => (report()?.closes ?? []).filter((c) => (c.differenceFils ?? 0) < 0).length;

  /** Net sales against the days before: "12% more than 1 to 7 Dec". */
  const comparison = () => {
    const r = report();
    const b = before();
    if (!r || !b || b.from !== beforeRange(r.from, r.to)[0]) return null;
    const was = b.totals.netFils;
    const now = r.totals.netFils;
    const span = rangeLabel(b.from, b.to, today());
    // Days before the shop's first sales, or a shop shut for weeks, would
    // make any comparison meaningless.
    const open = (rep: SalesReport) => rep.days.filter((d) => d.orders > 0).length;
    if (was > 0 && open(b) < open(r) * 0.75) return `${span} had sales on too few days to compare with.`;
    if (was <= 0) return now > 0 ? `Nothing was sold ${oneDay() ? "the same day a week before" : "in the days before"}.` : null;
    const pct = Math.round(((now - was) / was) * 100);
    if (pct === 0) return `The same as ${span}, ${formatAmount(was)}.`;
    return `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than ${span}, when it was ${formatAmount(was)}.`;
  };

  return (
    <SalesContext.Provider
      value={{ report, before, loading, from, to, today, oneDay, shopId: () => (shop() ? params.shop : undefined), timeZone }}
    >
      <div class="workspace sales">
        <section class="wall" aria-label="Sales">
          <div class="wall-head">
            <h1>Sales</h1>
            <nav class="sub-tabs" aria-label="Sales">
              <For each={tabs}>
                {(t) => (
                  <A href={`/sales${t.path}${location.search}`} class="tab" end>
                    {t.label}
                    <Show when={t.path === "/cash" && shortCount() > 0}>
                      <span class="short">{shortCount()} short</span>
                    </Show>
                  </A>
                )}
              </For>
            </nav>
          </div>
          <VatNotice />
          <OverdueInvoices />
          <div class="filters" role="group" aria-label="Dates">
            <For each={presets}>
              {(p) => (
                <button type="button" class="chip" aria-pressed={preset()?.id === p.id} onClick={() => pick(p.range(today()))}>
                  {p.label}
                </button>
              )}
            </For>
            <span class="dates">
              <label>
                <span class="visually-hidden">From</span>
                <input type="date" class="input date" value={from()} max={today()} onChange={(e) => setFrom(e.currentTarget.value)} />
              </label>
              <span class="muted">to</span>
              <label>
                <span class="visually-hidden">To</span>
                <input type="date" class="input date" value={to()} max={today()} onChange={(e) => setTo(e.currentTarget.value)} />
              </label>
            </span>
            <Show when={shops().length > 1}>
              <select class="input shop" value={params.shop ?? ""} onChange={(e) => setParams({ shop: e.currentTarget.value || undefined })}>
                <option value="">All shops</option>
                <For each={shops()}>{(s) => <option value={s.id} selected={(params.shop ?? "") === s.id}>{s.name}</option>}</For>
              </select>
            </Show>
          </div>

          <Show when={tooLong()}>
            <p class="banner" role="alert">Choose at most a year at a time.</p>
          </Show>
          <Show when={error() && !tooLong()}>
            <p class="banner" role="alert">{error()}</p>
          </Show>

          <Show when={!tooLong()}>{props.children}</Show>
          <Show when={!report() && !error() && !tooLong()}>
            <p class="loading">Adding up the sales.</p>
          </Show>
        </section>

        <aside class="slip-wrap" aria-label="Totals">
          <Show when={report()}>
            {(r) => (
              <div class="slip" classList={{ stale: loading() }}>
                <p class="slip-date">
                  {rangeLabel(r().from, r().to, today())}
                  <Show when={shops().length > 1}>
                    <br />
                    {shop()?.name ?? "All shops"}
                  </Show>
                </p>
                <p class="slip-label">Net sales</p>
                <p class="hero">
                  <span class="cur">{currencyCode()}</span> {formatAmount(r().totals.netFils)}
                </p>
                <p class="meta">
                  {orders(r().totals.orders)}
                  <Show when={r().totals.orders > 0}>
                    , {formatAmount(Math.round(r().totals.grossFils / r().totals.orders))} on average
                  </Show>
                </p>
                <Show when={comparison()}>
                  <p class="meta compare">{comparison()}</p>
                </Show>
                <dl class="slip-lines">
                  <div>
                    <dt>Sales</dt>
                    <dd>{formatAmount(r().totals.grossFils)}</dd>
                  </div>
                  <div>
                    <dt>
                      Refunds
                      <Show when={r().totals.refunds > 0}> ({r().totals.refunds})</Show>
                    </dt>
                    <dd>{r().totals.refundsFils ? "-" + formatAmount(r().totals.refundsFils) : formatAmount(0)}</dd>
                  </div>
                </dl>
                <Show
                  when={r().totals.costFils > 0}
                  fallback={
                    <Show when={r().totals.orders > 0}>
                      <p class="meta slip-note">
                        Give items their cost on <A href="/menu">Menu</A> to see the profit here.
                      </p>
                    </Show>
                  }
                >
                  <dl class="slip-lines">
                    <div>
                      <dt>What it cost</dt>
                      <dd>-{formatAmount(r().totals.costFils)}</dd>
                    </div>
                    <div class="profit">
                      <dt>Profit</dt>
                      <dd>{formatAmount(r().totals.profitFils)}</dd>
                    </div>
                  </dl>
                  <p class="meta slip-note">
                    A {margin(r().totals.profitFils, r().totals.profitFils + r().totals.costFils)} margin, after refunds.
                    <Show when={r().totals.uncostedFils > 0}>
                      {" "}It leaves out {formatAmount(r().totals.uncostedFils)} of sales of items without a cost.
                    </Show>
                  </p>
                </Show>
                <dl class="slip-lines">
                  <div>
                    <dt>Paid in cash{paidShare(r().totals.cashFils, r().totals.cardFils)}</dt>
                    <dd>{formatAmount(r().totals.cashFils)}</dd>
                  </div>
                  <div>
                    <dt>Paid by card{paidShare(r().totals.cardFils, r().totals.cashFils)}</dt>
                    <dd>{formatAmount(r().totals.cardFils)}</dd>
                  </div>
                  <Show when={r().totals.refundsCashFils > 0}>
                    <div>
                      <dt>Refunded in cash</dt>
                      <dd>-{formatAmount(r().totals.refundsCashFils)}</dd>
                    </div>
                  </Show>
                </dl>
                <Show when={r().totals.voids > 0}>
                  <dl class="slip-lines">
                    <div class="muted">
                      <dt>Voided, not counted ({r().totals.voids})</dt>
                      <dd>{formatAmount(r().totals.voidsFils)}</dd>
                    </div>
                  </dl>
                </Show>
              </div>
            )}
          </Show>
          <For each={behind()}>
            {(t) => (
              <p class="meta behind">
                {t.code}
                {t.name ? `, ${t.name},` : ""}{" "}
                {t.lastSeenAt ? `was last in touch ${when(t.lastSeenAt)}.` : "hasn't been in touch yet."} Sales it made since
                will show once it is online.
              </p>
            )}
          </For>
        </aside>
      </div>
    </SalesContext.Provider>
  );
}
