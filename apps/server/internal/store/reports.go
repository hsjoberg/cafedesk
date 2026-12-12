package store

import (
	"context"
	"sort"
	"time"

	"cafedesk/apps/server/internal/api"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The reports count a sale or refund on the business day the till had open
// when it happened, as the till's own day report does, so the two agree. A
// day the till opened at 7 in the morning and closed after midnight is one
// date. Hours are the clock in the shop's time zone.

// inDays limits a query to orders or refunds, aliased x, whose business day
// d falls in the report: $1 organization, $2 and $3 the dates, $4 the shop
// or NULL for all.
const inDays = `x.org_id = $1 AND d.date BETWEEN $2::date AND $3::date AND ($4::uuid IS NULL OR x.shop_id = $4)`

const dateLayout = "2006-01-02"

// TestOrderReason is the till's void reason for an order rung up to try the
// till or its printer: such an order isn't a sale at all, so the reports
// leave it out even from the voids.
const TestOrderReason = "Test order"

// SalesReport sums an organization's sales from one business date to
// another, both included, in one shop or all of them.
func (s *Store) SalesReport(ctx context.Context, orgID uuid.UUID, from, to time.Time, shopID *uuid.UUID) (api.SalesReport, error) {
	rep := api.SalesReport{From: from.Format(dateLayout), To: to.Format(dateLayout),
		Days: []api.DaySales{}, Hours: make([]api.HourSales, 24), Items: []api.ItemSales{},
		Tills: []api.TillSales{}, Staff: []api.StaffSales{}, Closes: []api.DayClose{}, CashMovements: []api.CashMovement{},
		WeekHours: []api.WeekHourSales{}}
	for h := range rep.Hours {
		rep.Hours[h].Hour = h
	}
	if err := s.checkShop(ctx, orgID, shopID); err != nil {
		return rep, err
	}
	args := []any{orgID, rep.From, rep.To, shopID}

	// One snapshot, so a till sending meanwhile can't make the parts disagree.
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		t := &rep.Totals
		rows, err := tx.Query(ctx, `SELECT g::date::text,
				COALESCE(o.orders, 0), COALESCE(o.gross, 0), COALESCE(o.cash, 0), COALESCE(o.voids, 0), COALESCE(o.voided, 0),
				COALESCE(r.refunds, 0), COALESCE(r.total, 0), COALESCE(r.cash, 0)
			FROM generate_series($2::date, $3::date, interval '1 day') g
			LEFT JOIN (SELECT d.date,
					COUNT(*) FILTER (WHERE x.status = 'completed') AS orders,
					SUM(x.total_fils) FILTER (WHERE x.status = 'completed')::bigint AS gross,
					SUM(x.total_fils) FILTER (WHERE x.status = 'completed' AND x.payment_method = 'cash')::bigint AS cash,
					COUNT(*) FILTER (WHERE x.status = 'voided' AND x.void_reason IS DISTINCT FROM '`+TestOrderReason+`') AS voids,
					SUM(x.total_fils) FILTER (WHERE x.status = 'voided' AND x.void_reason IS DISTINCT FROM '`+TestOrderReason+`')::bigint AS voided
				FROM orders x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+` GROUP BY d.date) o ON o.date = g::date
			LEFT JOIN (SELECT d.date, COUNT(*) AS refunds, SUM(x.total_fils)::bigint AS total,
					SUM(x.total_fils) FILTER (WHERE x.method = 'cash')::bigint AS cash
				FROM refunds x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+` GROUP BY d.date) r ON r.date = g::date
			ORDER BY g`, args...)
		if err != nil {
			return err
		}
		for rows.Next() {
			var day api.DaySales
			var cash, voided, refundsCash int64
			var voids, refunds int
			if err := rows.Scan(&day.Date, &day.Orders, &day.GrossFils, &cash, &voids, &voided, &refunds, &day.RefundsFils, &refundsCash); err != nil {
				return err
			}
			day.NetFils = day.GrossFils - day.RefundsFils
			rep.Days = append(rep.Days, day)
			t.Orders += day.Orders
			t.GrossFils += day.GrossFils
			t.CashFils += cash
			t.Voids += voids
			t.VoidsFils += voided
			t.Refunds += refunds
			t.RefundsFils += day.RefundsFils
			t.RefundsCashFils += refundsCash
		}
		if err := rows.Err(); err != nil {
			return err
		}
		t.CardFils = t.GrossFils - t.CashFils
		t.NetFils = t.GrossFils - t.RefundsFils

		rows, err = tx.Query(ctx, `SELECT extract(hour FROM x.created_at AT TIME ZONE sh.timezone)::int,
				COUNT(*), SUM(x.total_fils)::bigint
			FROM orders x JOIN business_days d ON d.id = x.business_day_id JOIN shops sh ON sh.id = x.shop_id
			WHERE `+inDays+` AND x.status = 'completed' GROUP BY 1`, args...)
		if err != nil {
			return err
		}
		for rows.Next() {
			var h api.HourSales
			if err := rows.Scan(&h.Hour, &h.Orders, &h.GrossFils); err != nil {
				return err
			}
			rep.Hours[h.Hour] = h
		}
		if err := rows.Err(); err != nil {
			return err
		}

		// What sold, its cost and its profit, in one pass over the lines (it
		// is the slow part), by day and item: added up below into the
		// items, the totals and each day. A refund counts on the day of the
		// sale it refunds, so the days add up to the totals. Profit is the
		// sales with a cost, less their refunds, less the cost.
		rows, err = tx.Query(ctx, costedLines+` SELECT c.date::text, c.item_id,
				(array_agg(c.name ORDER BY c.created_at DESC))[1], MAX(c.created_at),
				SUM(c.qty)::int, SUM(c.line_total_fils)::bigint, bool_and(c.cost IS NOT NULL),
				COALESCE(SUM(c.cost), 0)::bigint,
				COALESCE(SUM(c.line_total_fils) FILTER (WHERE c.cost IS NOT NULL), 0)::bigint,
				COALESCE(SUM(r.amount) FILTER (WHERE c.cost IS NOT NULL), 0)::bigint
			FROM costed c
			LEFT JOIN (SELECT rl.order_line_id, SUM(rl.amount_fils) AS amount FROM refund_lines rl
				WHERE rl.order_line_id IN (SELECT id FROM costed) GROUP BY 1) r ON r.order_line_id = c.id
			GROUP BY 1, 2`, args...)
		if err != nil {
			return err
		}
		byDate := make(map[string]*api.DaySales, len(rep.Days))
		for i := range rep.Days {
			byDate[rep.Days[i].Date] = &rep.Days[i]
		}
		type item struct {
			api.ItemSales
			last     time.Time
			cost     int64
			allKnown bool
		}
		items := map[string]*item{}
		var costedSales, costedRefunds int64
		for rows.Next() {
			var date, itemID, name string
			var last time.Time
			var qty int
			var gross, cost, costedGross, refunded int64
			var known bool
			if err := rows.Scan(&date, &itemID, &name, &last, &qty, &gross, &known, &cost, &costedGross, &refunded); err != nil {
				return err
			}
			it := items[itemID]
			if it == nil {
				it = &item{ItemSales: api.ItemSales{ItemId: itemID}, allKnown: true}
				items[itemID] = it
			}
			if last.After(it.last) {
				it.last, it.Name = last, name
			}
			it.Qty += qty
			it.GrossFils += gross
			it.cost += cost
			it.allKnown = it.allKnown && known
			t.CostFils += cost
			t.UncostedFils += gross - costedGross
			costedSales += costedGross
			costedRefunds += refunded
			if d := byDate[date]; d != nil {
				d.CostFils += cost
				d.ProfitFils += costedGross - refunded - cost
				d.UncostedFils += gross - costedGross
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}
		t.ProfitFils = costedSales - costedRefunds - t.CostFils
		for _, it := range items {
			if it.allKnown {
				it.CostFils = &it.cost
			}
			rep.Items = append(rep.Items, it.ItemSales)
		}
		// Most taken first, then most sold, then by name.
		sort.Slice(rep.Items, func(i, j int) bool {
			a, b := rep.Items[i], rep.Items[j]
			if a.GrossFils != b.GrossFils {
				return a.GrossFils > b.GrossFils
			}
			if a.Qty != b.Qty {
				return a.Qty > b.Qty
			}
			return a.Name < b.Name
		})

		rows, err = tx.Query(ctx, `SELECT extract(isodow FROM d.date)::int, extract(hour FROM x.created_at AT TIME ZONE sh.timezone)::int,
				COUNT(*), SUM(x.total_fils)::bigint
			FROM orders x JOIN business_days d ON d.id = x.business_day_id JOIN shops sh ON sh.id = x.shop_id
			WHERE `+inDays+` AND x.status = 'completed' GROUP BY 1, 2 ORDER BY 1, 2`, args...)
		if err != nil {
			return err
		}
		rep.WeekHours, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.WeekHourSales, error) {
			var w api.WeekHourSales
			err := r.Scan(&w.Weekday, &w.Hour, &w.Orders, &w.GrossFils)
			return w, err
		})
		if err != nil {
			return err
		}

		rows, err = tx.Query(ctx, `SELECT t.id, t.code, t.name, COALESCE(o.orders, 0), COALESCE(o.gross, 0), COALESCE(r.total, 0)
			FROM terminals t
			LEFT JOIN (SELECT x.terminal_id, COUNT(*) AS orders, SUM(x.total_fils)::bigint AS gross
				FROM orders x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+` AND x.status = 'completed' GROUP BY 1) o ON o.terminal_id = t.id
			LEFT JOIN (SELECT x.terminal_id, SUM(x.total_fils)::bigint AS total
				FROM refunds x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+` GROUP BY 1) r ON r.terminal_id = t.id
			WHERE t.org_id = $1 AND (o.orders IS NOT NULL OR r.total IS NOT NULL)
			ORDER BY length(t.code), t.code`, args...)
		if err != nil {
			return err
		}
		rep.Tills, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.TillSales, error) {
			var ts api.TillSales
			err := r.Scan(&ts.TerminalId, &ts.Code, &ts.Name, &ts.Orders, &ts.GrossFils, &ts.RefundsFils)
			ts.NetFils = ts.GrossFils - ts.RefundsFils
			return ts, err
		})
		if err != nil {
			return err
		}

		// Each person: the orders they took, the refunds they gave and the
		// orders they voided.
		rows, err = tx.Query(ctx, `WITH acts AS (
				SELECT x.staff_id AS id, x.staff_name AS name, x.created_at AS at,
					1 AS orders, x.total_fils AS gross, 0 AS refunds, 0::bigint AS refunded, 0 AS voids, 0::bigint AS voided
				FROM orders x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+` AND x.status = 'completed'
				UNION ALL
				SELECT x.staff_id, x.staff_name, x.created_at, 0, 0, 1, x.total_fils, 0, 0
				FROM refunds x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+`
				UNION ALL
				SELECT x.voided_by, x.voided_by_name, COALESCE(x.voided_at, x.created_at), 0, 0, 0, 0, 1, x.total_fils
				FROM orders x JOIN business_days d ON d.id = x.business_day_id
				WHERE `+inDays+` AND x.status = 'voided' AND x.voided_by IS NOT NULL
					AND x.void_reason IS DISTINCT FROM '`+TestOrderReason+`')
			SELECT id, (array_agg(name ORDER BY at DESC) FILTER (WHERE name IS NOT NULL))[1],
				SUM(orders)::int, SUM(gross)::bigint, SUM(refunds)::int, SUM(refunded)::bigint, SUM(voids)::int, SUM(voided)::bigint
			FROM acts GROUP BY id ORDER BY 4 DESC, 2`, args...)
		if err != nil {
			return err
		}
		rep.Staff, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.StaffSales, error) {
			var st api.StaffSales
			var name *string
			err := r.Scan(&st.StaffId, &name, &st.Orders, &st.GrossFils, &st.Refunds, &st.RefundsFils, &st.Voids, &st.VoidsFils)
			if name != nil {
				st.Name = *name
			}
			return st, err
		})
		if err != nil {
			return err
		}

		rows, err = tx.Query(ctx, `SELECT x.id, x.date::text, t.code, t.name, x.opened_at, x.opened_by_name,
				x.closed_at, x.closed_by_name, x.opening_float_fils, x.counted_cash_fils,
				COALESCE((SELECT SUM(o.total_fils) FROM orders o
					WHERE o.business_day_id = x.id AND o.status = 'completed' AND o.payment_method = 'cash'), 0)::bigint,
				COALESCE((SELECT SUM(r.total_fils) FROM refunds r
					WHERE r.business_day_id = x.id AND r.method = 'cash'), 0)::bigint,
				COALESCE((SELECT SUM(m.amount_fils) FROM cash_movements m WHERE m.business_day_id = x.id), 0)::bigint
			FROM business_days x JOIN terminals t ON t.id = x.terminal_id
			WHERE x.org_id = $1 AND x.date BETWEEN $2::date AND $3::date AND ($4::uuid IS NULL OR x.shop_id = $4)
			ORDER BY x.date DESC, length(t.code), t.code, x.opened_at DESC`, args...)
		if err != nil {
			return err
		}
		rep.Closes, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.DayClose, error) {
			var c api.DayClose
			err := r.Scan(&c.Id, &c.Date, &c.TerminalCode, &c.TerminalName, &c.OpenedAt, &c.OpenedByName,
				&c.ClosedAt, &c.ClosedByName, &c.FloatFils, &c.CountedFils, &c.CashSalesFils, &c.CashRefundsFils,
				&c.CashMovementsFils)
			c.ExpectedFils = c.FloatFils + c.CashSalesFils - c.CashRefundsFils + c.CashMovementsFils
			if c.ClosedAt != nil && c.CountedFils != nil {
				d := *c.CountedFils - c.ExpectedFils
				c.DifferenceFils = &d
			} else {
				c.CountedFils = nil
			}
			return c, err
		})
		if err != nil {
			return err
		}

		rows, err = tx.Query(ctx, `SELECT m.id, d.date::text, t.code, m.created_at, m.amount_fils, m.reason,
				m.staff_name, m.approved_by_name
			FROM cash_movements m JOIN business_days d ON d.id = m.business_day_id JOIN terminals t ON t.id = m.terminal_id
			WHERE m.org_id = $1 AND d.date BETWEEN $2::date AND $3::date AND ($4::uuid IS NULL OR m.shop_id = $4)
			ORDER BY m.created_at DESC`, args...)
		if err != nil {
			return err
		}
		rep.CashMovements, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.CashMovement, error) {
			var m api.CashMovement
			err := r.Scan(&m.Id, &m.Date, &m.TerminalCode, &m.CreatedAt, &m.AmountFils, &m.Reason,
				&m.StaffName, &m.ApprovedByName)
			return m, err
		})
		return err
	})
	return rep, err
}
