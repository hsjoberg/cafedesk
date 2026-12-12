package store

import (
	"context"
	"time"

	"cafedesk/apps/server/internal/api"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// checkShop returns ErrNotFound unless the shop, when there is one, is the
// organization's.
func (s *Store) checkShop(ctx context.Context, orgID uuid.UUID, shopID *uuid.UUID) error {
	if shopID == nil {
		return nil
	}
	var ok bool
	if err := s.pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM shops WHERE id = $1 AND org_id = $2)", *shopID, orgID).
		Scan(&ok); err != nil {
		return err
	}
	if !ok {
		return &Problem{ErrNotFound, "There's no such shop."}
	}
	return nil
}

// soldLines limits order lines, aliased l, to the completed orders in a
// report's days (see inDays).
const soldLines = `order_lines l JOIN orders x ON x.id = l.order_id JOIN business_days d ON d.id = x.business_day_id
	WHERE ` + inDays + ` AND x.status = 'completed'`

// ItemsReport is what sold from one business date to another, item by item,
// against as many days just before.
func (s *Store) ItemsReport(ctx context.Context, orgID uuid.UUID, from, to time.Time, shopID *uuid.UUID) (api.ItemsReport, error) {
	days := int(to.Sub(from).Hours()/24+0.5) + 1
	rep := api.ItemsReport{From: from.Format(dateLayout), To: to.Format(dateLayout),
		BeforeFrom: from.AddDate(0, 0, -days).Format(dateLayout), BeforeTo: from.AddDate(0, 0, -1).Format(dateLayout),
		Items: []api.ItemStats{}, NotSold: []api.MenuItemRef{}, Pairs: []api.ItemPair{}, Options: []api.OptionSales{}}
	if err := s.checkShop(ctx, orgID, shopID); err != nil {
		return rep, err
	}
	args := []any{orgID, rep.From, rep.To, shopID}

	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM orders x JOIN business_days d ON d.id = x.business_day_id
			WHERE `+inDays+` AND x.status = 'completed'`, args...).Scan(&rep.Orders); err != nil {
			return err
		}

		// Items are matched to today's menu by ID, as text: a till's demo
		// menu has IDs that aren't UUIDs.
		rows, err := tx.Query(ctx, costedLines+`, sold AS (
				SELECT item_id, (array_agg(name ORDER BY created_at DESC))[1] AS name, SUM(qty)::int AS qty,
					COUNT(DISTINCT order_id)::int AS orders, SUM(line_total_fils)::bigint AS gross,
					CASE WHEN bool_and(cost IS NOT NULL) THEN SUM(cost)::bigint END AS cost
				FROM costed GROUP BY item_id
			), before AS (
				SELECT l.item_id, SUM(l.qty)::int AS qty, SUM(l.line_total_fils)::bigint AS gross
				FROM order_lines l JOIN orders x ON x.id = l.order_id JOIN business_days d ON d.id = x.business_day_id
				WHERE x.org_id = $1 AND d.date BETWEEN $5::date AND $6::date AND ($4::uuid IS NULL OR x.shop_id = $4)
					AND x.status = 'completed'
				GROUP BY 1
			)
			SELECT s.item_id, s.name, c.id, COALESCE(c.name, ''), COALESCE(c.color, ''), s.qty, s.orders, s.gross, s.cost,
				COALESCE(b.qty, 0), COALESCE(b.gross, 0)
			FROM sold s
			LEFT JOIN items i ON i.org_id = $1 AND i.id::text = s.item_id
			LEFT JOIN categories c ON c.id = i.category_id
			LEFT JOIN before b ON b.item_id = s.item_id
			ORDER BY s.gross DESC, s.qty DESC, s.name`, orgID, rep.From, rep.To, shopID, rep.BeforeFrom, rep.BeforeTo)
		if err != nil {
			return err
		}
		rep.Items, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.ItemStats, error) {
			var it api.ItemStats
			err := r.Scan(&it.ItemId, &it.Name, &it.CategoryId, &it.Category, &it.Color, &it.Qty, &it.Orders, &it.GrossFils,
				&it.CostFils, &it.QtyBefore, &it.GrossBeforeFils)
			return it, err
		})
		if err != nil {
			return err
		}

		rows, err = tx.Query(ctx, `SELECT i.id, i.name, c.name, c.color
			FROM items i JOIN categories c ON c.id = i.category_id
			WHERE i.org_id = $1 AND NOT i.archived AND NOT c.archived
				AND i.id::text NOT IN (SELECT DISTINCT l.item_id FROM `+soldLines+`)
			ORDER BY c.position, i.position`, args...)
		if err != nil {
			return err
		}
		rep.NotSold, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.MenuItemRef, error) {
			var it api.MenuItemRef
			err := r.Scan(&it.ItemId, &it.Name, &it.Category, &it.Color)
			return it, err
		})
		if err != nil {
			return err
		}

		rows, err = tx.Query(ctx, `WITH sold AS (
				SELECT DISTINCT l.order_id, l.item_id FROM `+soldLines+`
			), names AS (
				SELECT DISTINCT ON (l.item_id) l.item_id, l.name FROM `+soldLines+`
				ORDER BY l.item_id, x.created_at DESC
			)
			SELECT a.item_id, na.name, b.item_id, nb.name, COUNT(*)::int
			FROM sold a JOIN sold b ON b.order_id = a.order_id AND b.item_id > a.item_id
			JOIN names na ON na.item_id = a.item_id JOIN names nb ON nb.item_id = b.item_id
			GROUP BY 1, 2, 3, 4 HAVING COUNT(*) >= 2
			ORDER BY 5 DESC, 2, 4 LIMIT 20`, args...)
		if err != nil {
			return err
		}
		rep.Pairs, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.ItemPair, error) {
			var p api.ItemPair
			err := r.Scan(&p.A, &p.AName, &p.B, &p.BName, &p.Orders)
			return p, err
		})
		if err != nil {
			return err
		}

		// Groups in the order of how often they were chosen from, and the
		// options in each the most chosen first.
		rows, err = tx.Query(ctx, `SELECT m.group_name, m.name, SUM(l.qty)::int, SUM(m.price_delta_fils * l.qty)::bigint
			FROM order_line_modifiers m, `+soldLines+` AND l.id = m.line_id
			GROUP BY 1, 2
			ORDER BY SUM(SUM(l.qty)) OVER (PARTITION BY m.group_name) DESC, 1, 3 DESC, 2`, args...)
		if err != nil {
			return err
		}
		rep.Options, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (api.OptionSales, error) {
			var o api.OptionSales
			err := r.Scan(&o.Group, &o.Name, &o.Qty, &o.ExtraFils)
			return o, err
		})
		return err
	})
	return rep, err
}
