import { createContext, useContext, type Accessor } from "solid-js";
import type { SalesReport } from "../../api/client";

/** What every Sales tab shares: the dates, the shop, and the report on them. */
export type Sales = {
  report: Accessor<SalesReport | undefined>;
  /** The same report for as many days just before, to compare with. */
  before: Accessor<SalesReport | undefined>;
  loading: Accessor<boolean>;
  from: Accessor<string>;
  to: Accessor<string>;
  today: Accessor<string>;
  oneDay: Accessor<boolean>;
  /** The chosen shop's ID, or undefined for all of them. */
  shopId: Accessor<string | undefined>;
  timeZone: Accessor<string>;
};

export const SalesContext = createContext<Sales>();

export function useSales(): Sales {
  const s = useContext(SalesContext);
  if (!s) throw new Error("useSales outside the Sales page");
  return s;
}

export const hourName = (h: number) =>
  new Date(Date.UTC(2000, 0, 1, h)).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** Profit as a share of sales, as "58%". */
export const margin = (profit: number, sales: number) => (sales > 0 ? `${Math.round((profit / sales) * 100)}%` : "");

export const orders = (n: number) => (n === 1 ? "1 order" : `${n} orders`);

/** A category's color, as the till's signage. */
export function Swatch(props: { color: string }) {
  return <span class="swatch" style={{ "--band": props.color || "var(--rule)" }} aria-hidden="true" />;
}
