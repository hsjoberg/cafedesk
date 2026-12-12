import { For, Show } from "solid-js";
import { formatAmount } from "../../money";
import { useSales } from "./shared";

/** Who took the orders and on which till, with the refunds and voids each person made. */
export function StaffTab() {
  const s = useSales();
  return (
    <Show when={s.report()}>
      {(r) => (
        <div class="report" classList={{ stale: s.loading() }} aria-busy={s.loading()}>
          <section class="panel">
            <h2>By staff</h2>
            <Show when={r().staff.length} fallback={<p class="empty">No one took an order on these dates.</p>}>
              <div class="table-wrap">
                <table class="table">
                  <thead>
                    <tr>
                      <th scope="col">Who</th>
                      <th scope="col" class="n">Orders</th>
                      <th scope="col" class="n">Sales</th>
                      <th scope="col" class="n">Average</th>
                      <th scope="col" class="n">Refunds</th>
                      <th scope="col" class="n">Voids</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={r().staff}>
                      {(p) => (
                        <tr>
                          <th scope="row">{p.name}</th>
                          <td class="n">{p.orders}</td>
                          <td class="n">{formatAmount(p.grossFils)}</td>
                          <td class="n">{p.orders ? formatAmount(Math.round(p.grossFils / p.orders)) : ""}</td>
                          <td class="n">
                            <Show when={p.refunds} fallback={<span class="muted">None</span>}>
                              {formatAmount(p.refundsFils)} ({p.refunds})
                            </Show>
                          </td>
                          <td class="n">
                            <Show when={p.voids} fallback={<span class="muted">None</span>}>
                              {formatAmount(p.voidsFils)} ({p.voids})
                            </Show>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
              <p class="meta">
                Refunds are counted for whoever gave them, and voids for whoever voided the order, whoever approved it.
                Test orders aren't counted.
              </p>
            </Show>
          </section>

          <section class="panel">
            <h2>By till</h2>
            <Show when={r().tills.length} fallback={<p class="empty">No till sold anything on these dates.</p>}>
              <table class="table">
                <thead>
                  <tr>
                    <th scope="col">Till</th>
                    <th scope="col" class="n">Orders</th>
                    <th scope="col" class="n">Sales</th>
                    <th scope="col" class="n">Refunds</th>
                    <th scope="col" class="n">Net</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={r().tills}>
                    {(t) => (
                      <tr>
                        <th scope="row">
                          {t.code}
                          <Show when={t.name}>
                            <span class="muted">, {t.name}</span>
                          </Show>
                        </th>
                        <td class="n">{t.orders}</td>
                        <td class="n">{formatAmount(t.grossFils)}</td>
                        <td class="n">{t.refundsFils ? "-" + formatAmount(t.refundsFils) : formatAmount(0)}</td>
                        <td class="n">{formatAmount(t.netFils)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Show>
          </section>
        </div>
      )}
    </Show>
  );
}
