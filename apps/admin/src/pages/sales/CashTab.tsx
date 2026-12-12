import { createSignal, For, Show } from "solid-js";
import type { CashMovement, DayClose } from "../../api/client";
import { shortDate } from "../../dates";
import { formatAmount } from "../../money";
import { useSales } from "./shared";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** Whether the cash adds up: each till's days and counts, and cash put in or taken out. */
export function CashTab() {
  const s = useSales();
  const shortCount = () => (s.report()?.closes ?? []).filter((c) => (c.differenceFils ?? 0) < 0).length;
  // Over a week or more, the days that weren't counted fold away, and so
  // do the counts that came out exact: the owner looks for the ones that
  // didn't. A day still open stays.
  const [allCloses, setAllCloses] = createSignal(false);
  const needsLook = (c: DayClose) => !c.closedAt || (c.differenceFils !== undefined && c.differenceFils !== 0);
  const closes = () => {
    const list = s.report()?.closes ?? [];
    return allCloses() || list.length <= 6 ? list : list.filter(needsLook);
  };
  const hidden = () => (s.report()?.closes ?? []).length - closes().length;
  const anyMoved = () => closes().some((c) => c.cashMovementsFils !== 0);

  return (
    <Show when={s.report()}>
      {(r) => (
        <div class="report" classList={{ stale: s.loading() }} aria-busy={s.loading()}>
          <section class="panel">
            <div class="panel-head">
              <h2>Cash counts</h2>
              <Show when={shortCount() > 0}>
                <span class="short">{shortCount() === 1 ? "1 count short" : `${shortCount()} counts short`}</span>
              </Show>
            </div>
            <p class="meta">
              What each till's drawer should hold at closing: what it started with, plus cash sales, less cash refunds. A
              day starts with what the day before left, so a count covers every day since the last one.
            </p>
            <Show when={r().closes.length} fallback={<p class="empty">No till opened a day on these dates.</p>}>
              <Show when={closes().length} fallback={<p class="empty">Every count came out exact, and no day is open.</p>}>
                <div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr>
                        <th scope="col">Day</th>
                        <th scope="col">Till</th>
                        <th scope="col">Open</th>
                        <th scope="col" class="n">Start</th>
                        <Show when={anyMoved()}>
                          <th scope="col" class="n">In or out</th>
                        </Show>
                        <th scope="col" class="n">Expected</th>
                        <th scope="col" class="n">Counted</th>
                        <th scope="col" class="n">Difference</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={closes()}>{(c) => <CloseRow close={c} moved={anyMoved()} />}</For>
                    </tbody>
                  </table>
                </div>
              </Show>
              <Show when={hidden() > 0 || allCloses()}>
                <div class="row">
                  <Show when={!allCloses()}>
                    <span class="meta">
                      {hidden() === 1 ? "1 more day, not counted or exact." : `${hidden()} more days, not counted or exact.`}
                    </span>
                  </Show>
                  <button type="button" class="btn btn-plain btn-small" onClick={() => setAllCloses(!allCloses())}>
                    {allCloses() ? "Show only the ones to check" : "Show all"}
                  </button>
                </div>
              </Show>
            </Show>
          </section>

          <section class="panel">
            <h2>Cash in and out</h2>
            <Show
              when={r().cashMovements.length}
              fallback={<p class="empty">No cash was put in or taken out of a till on these dates.</p>}
            >
              <div class="table-wrap">
                <table class="table">
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Till</th>
                      <th scope="col">Why</th>
                      <th scope="col">Who</th>
                      <th scope="col" class="n">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={r().cashMovements}>{(m) => <MovementRow movement={m} />}</For>
                  </tbody>
                </table>
              </div>
            </Show>
          </section>
        </div>
      )}
    </Show>
  );
}

/**
 * "Ravi, 06:10 to 23:40", naming whoever closed when someone else did, or
 * that the day closed by itself.
 */
function shift(c: DayClose): string {
  const opened = time(c.openedAt);
  if (!c.closedAt) return `${c.openedByName}, open since ${opened}`;
  const closed = time(c.closedAt);
  if (!c.closedByName) return `${c.openedByName} ${opened}, closed by itself ${closed}`;
  if (c.closedByName === c.openedByName) return `${c.openedByName}, ${opened} to ${closed}`;
  return `${c.openedByName} ${opened}, ${c.closedByName} ${closed}`;
}

/** An amount with its sign: "+50.00", "−500.00". */
function signed(fils: number): string {
  if (fils === 0) return formatAmount(0);
  return (fils > 0 ? "+" : "−") + formatAmount(Math.abs(fils));
}

function CloseRow(props: { close: DayClose; moved: boolean }) {
  const c = () => props.close;
  const diff = () => c().differenceFils;
  return (
    <tr>
      <th scope="row">{shortDate(c().date, true)}</th>
      <td>{c().terminalCode}</td>
      <td class="who">{shift(c())}</td>
      <td class="n">{formatAmount(c().floatFils)}</td>
      <Show when={props.moved}>
        <td class="n">{c().cashMovementsFils !== 0 ? signed(c().cashMovementsFils) : ""}</td>
      </Show>
      <td class="n">{formatAmount(c().expectedFils)}</td>
      <td class="n">{c().countedFils !== undefined ? formatAmount(c().countedFils!) : ""}</td>
      <td class="n">
        <Show when={diff() !== undefined} fallback={<span class="muted">{c().closedAt ? "Not counted" : "Open"}</span>}>
          <Show when={diff() !== 0} fallback={<span class="muted">Exact</span>}>
            <span classList={{ short: diff()! < 0 }}>
              {formatAmount(Math.abs(diff()!))} {diff()! < 0 ? "short" : "over"}
            </span>
          </Show>
        </Show>
      </td>
    </tr>
  );
}

function MovementRow(props: { movement: CashMovement }) {
  const m = () => props.movement;
  return (
    <tr>
      <th scope="row">{when(m().createdAt)}</th>
      <td>{m().terminalCode}</td>
      <td>{m().amountFils < 0 ? `Taken out: ${m().reason}` : `Put in: ${m().reason}`}</td>
      <td class="who">
        {m().staffName === m().approvedByName ? m().staffName : `${m().staffName}, approved by ${m().approvedByName}`}
      </td>
      <td class="n">{signed(m().amountFils)}</td>
    </tr>
  );
}
