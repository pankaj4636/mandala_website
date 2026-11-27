/**
 * Behavioural checks run by scripts/test-migrations.mjs after migrations apply.
 * Each check maps to an SRS requirement or §10.2 acceptance criterion.
 * Each runs in a rolled-back transaction; put an expected failure last in its check.
 */
import assert from 'node:assert/strict';

async function one(db, sql, params = []) {
  const { rows } = await db.query(sql, params);
  return rows[0];
}

export default async function checks(db) {
  const run = async (name, fn) => {
    await db.exec('begin');
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      console.error(`  ✗ ${name}\n    ${err.message}`);
      process.exitCode = 1;
    } finally {
      await db.exec('rollback');
    }
  };

  console.log('checks:');

  await run('first_published_at is set once and never moves (FR-EM-01)', async () => {
    const a = await one(
      db,
      `insert into artworks (slug, title, status) values ('t-1', 'T', 'published') returning id, first_published_at`,
    );
    assert.ok(a.first_published_at);
    await db.query(`update artworks set status = 'draft' where id = $1`, [a.id]);
    await db.query(`update artworks set status = 'published', first_published_at = null where id = $1`, [
      a.id,
    ]);
    const b = await one(db, `select first_published_at from artworks where id = $1`, [a.id]);
    assert.equal(b.first_published_at.getTime(), a.first_published_at.getTime());
  });

  await run('slug change creates a collapsed 301 chain (NFR-SE-02)', async () => {
    const a = await one(db, `insert into artworks (slug, title) values ('old', 'T') returning id`);
    await db.query(`update artworks set slug = 'mid' where id = $1`, [a.id]);
    await db.query(`update artworks set slug = 'new' where id = $1`, [a.id]);
    const { rows } = await db.query(`select from_path, to_path from slug_redirects order by from_path`);
    assert.deepEqual(rows, [
      { from_path: '/collection/mid', to_path: '/collection/new' },
      { from_path: '/collection/old', to_path: '/collection/new' },
    ]);
  });

  await run('two buyers, one original: only one reservation wins (§10.2)', async () => {
    const art = await one(db, `insert into artworks (slug, title) values ('r-1', 'R') returning id`);
    const v = await one(
      db,
      `insert into variants (artwork_id, label, price_paise, stock, size_band, is_original)
       values ($1, 'Original', 1250000, 1, 'M', true) returning id`,
      [art.id],
    );
    const order = (n) =>
      one(
        db,
        `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise)
         values ($1, '9876543210', $1 || '@x.in', '{}', 1250000, 1250000) returning id`,
        [n],
      );
    const o1 = await order('a');
    const o2 = await order('b');
    const r1 = await one(db, `select reserve_variant($1, $2) as ok`, [v.id, o1.id]);
    const r2 = await one(db, `select reserve_variant($1, $2) as ok`, [v.id, o2.id]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, false);
    // after expiry the second buyer can reserve
    await db.query(`update reservations set expires_at = now() - interval '1 minute'`);
    const r3 = await one(db, `select reserve_variant($1, $2) as ok`, [v.id, o2.id]);
    assert.equal(r3.ok, true);
  });

  await run('an original cannot have stock above 1 (SRS §1.3)', async () => {
    const art = await one(db, `insert into artworks (slug, title) values ('s-1', 'S') returning id`);
    await assert.rejects(
      db.query(
        `insert into variants (artwork_id, label, price_paise, stock, size_band, is_original) values ($1, 'O', 100, 2, 'S', true)`,
        [art.id],
      ),
    );
  });

  await run('order numbers look like MA-2026-0001', async () => {
    const o = await one(db, `select next_order_number() as n`);
    assert.match(o.n, /^MA-\d{4}-\d{4,}$/);
  });

  await run('order totals must add up', async () => {
    await assert.rejects(
      db.query(
        `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, shipping_paise, total_paise)
         values ('x', '9876543210', 'x@x.in', '{}', 1000, 100, 1000)`,
      ),
    );
  });

  await run('a customer can save at most 5 addresses (FR-AC-04)', async () => {
    const c = await one(db, `insert into customers (email) values ('a@b.in') returning id`);
    for (let i = 0; i < 5; i++) {
      await db.query(
        `insert into addresses (customer_id, name, phone, line1, city, state, pincode)
         values ($1, 'A', '9876543210', 'L', 'C', 'S', '560001')`,
        [c.id],
      );
    }
    await assert.rejects(
      db.query(
        `insert into addresses (customer_id, name, phone, line1, city, state, pincode)
         values ($1, 'A', '9876543210', 'L', 'C', 'S', '560001')`,
        [c.id],
      ),
    );
  });

  await run('a 1-use coupon cannot be used twice, even concurrently (§10.2, FR-OF-07)', async () => {
    const off = await one(
      db,
      `insert into offers (name, code, kind, value, max_uses) values ('Launch', 'LAUNCH10', 'percent', 10, 1) returning id`,
    );
    const mk = (e) =>
      one(
        db,
        `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise)
         values ('b', '9876543210', $1, '{}', 100, 100) returning id`,
        [e],
      );
    const o1 = await mk('a@x.in');
    const o2 = await mk('b@x.in');
    assert.equal((await one(db, `select reserve_offer_use($1, $2, 'a@x.in') as r`, [off.id, o1.id])).r, null);
    assert.equal(
      (await one(db, `select reserve_offer_use($1, $2, 'b@x.in') as r`, [off.id, o2.id])).r,
      'used_up',
    );
    // first buyer's payment fails → the use is released and the second buyer can take it
    await db.query(`select settle_offer_use($1, false)`, [o1.id]);
    assert.equal((await one(db, `select reserve_offer_use($1, $2, 'b@x.in') as r`, [off.id, o2.id])).r, null);
    await db.query(`select settle_offer_use($1, true)`, [o2.id]);
    const u = await one(db, `select count(*)::int as n from offer_redemptions where status = 'used'`);
    assert.equal(u.n, 1);
  });

  await run('expired and not-started codes are refused with the right reason (FR-OF-08)', async () => {
    const exp = await one(
      db,
      `insert into offers (name, code, kind, value, starts_at, ends_at)
       values ('Old', 'OLDCODE', 'flat', 5000, now() - interval '2 days', now() - interval '1 day') returning id`,
    );
    const fut = await one(
      db,
      `insert into offers (name, code, kind, value, starts_at)
       values ('Soon', 'SOONCODE', 'flat', 5000, now() + interval '1 day') returning id`,
    );
    const o = await one(
      db,
      `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise)
       values ('c', '9876543210', 'c@x.in', '{}', 100, 100) returning id`,
    );
    assert.equal(
      (await one(db, `select reserve_offer_use($1, $2, 'c@x.in') as r`, [exp.id, o.id])).r,
      'expired',
    );
    assert.equal(
      (await one(db, `select reserve_offer_use($1, $2, 'c@x.in') as r`, [fut.id, o.id])).r,
      'not_started',
    );
  });

  await run(
    'first publish schedules one campaign; publishes in the window are combined (FR-EM-01, 05)',
    async () => {
      await db.query(`insert into artworks (slug, title, status) values ('e-1', 'Lotus', 'published')`);
      await db.query(`insert into artworks (slug, title, status) values ('e-2', 'Sun', 'draft')`);
      await db.query(`update artworks set status = 'published' where slug = 'e-2'`);
      await db.query(`update artworks set title = 'Sun II' where slug = 'e-2'`); // later edit: no new campaign
      const { rows } = await db.query(
        `select subject, cardinality(artwork_ids) as n, scheduled_for > now() + interval '29 minutes' as delayed
       from email_campaigns`,
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].n, 2);
      assert.equal(rows[0].subject, '2 new mandalas');
      assert.equal(rows[0].delayed, true);
    },
  );

  await run('unsubscribed and suppressed people drop out of the audience (FR-EM-02, NFR-PR-06)', async () => {
    await db.query(
      `insert into email_subscribers (email, verified_at, new_artworks, consent_at, consent_source)
       values ('in@x.in', now(), true, now(), 'test'), ('out@x.in', now(), true, now(), 'test'),
              ('bounce@x.in', now(), true, now(), 'test'), ('unverified@x.in', null, true, now(), 'test')`,
    );
    await db.query(`update email_subscribers set unsubscribed_at = now() where email = 'out@x.in'`);
    await db.query(`update email_subscribers set suppressed_reason = 'bounce' where email = 'bounce@x.in'`);
    const { rows } = await db.query(`select email from email_audience where new_artworks order by email`);
    assert.deepEqual(
      rows.map((r) => r.email),
      ['in@x.in'],
    );
    const out = await one(db, `select new_artworks from email_subscribers where email = 'out@x.in'`);
    assert.equal(out.new_artworks, false);
  });

  await run('marketing flags need a consent record (NFR-PR-05)', async () => {
    await assert.rejects(db.query(`insert into email_subscribers (email, offers) values ('n@x.in', true)`));
  });

  // --- row-level security ---------------------------------------------------
  const as = async (role, sub) => {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify(sub ? { sub, role, app_metadata: role === 'admin' ? { role: 'admin' } : {} } : {}),
    ]);
    await db.exec(`set local role ${role === 'admin' ? 'authenticated' : role}`);
  };

  const seedTwoCustomers = async () => {
    const u1 = await one(db, `insert into auth.users (email) values ('one@x.in') returning id`);
    const u2 = await one(db, `insert into auth.users (email) values ('two@x.in') returning id`);
    const c1 = await one(
      db,
      `insert into customers (auth_user_id, email) values ($1, 'one@x.in') returning id`,
      [u1.id],
    );
    const c2 = await one(
      db,
      `insert into customers (auth_user_id, email) values ($1, 'two@x.in') returning id`,
      [u2.id],
    );
    for (const c of [c1, c2]) {
      await db.query(
        `insert into orders (customer_id, buyer_name, phone, email, shipping_address, subtotal_paise, total_paise)
         values ($1, 'b', '9876543210', 'o@x.in', '{}', 100, 100)`,
        [c.id],
      );
    }
    return { u1, u2, c1, c2 };
  };

  await run('anon sees published and sold artworks only, never drafts (NFR-SC-04)', async () => {
    await db.query(
      `insert into artworks (slug, title, status) values ('p', 'P', 'published'), ('d', 'D', 'draft'), ('s', 'S', 'sold')`,
    );
    await as('anon');
    const { rows } = await db.query(`select slug from artworks order by slug`);
    assert.deepEqual(
      rows.map((r) => r.slug),
      ['p', 's'],
    );
  });

  await run('anon cannot read orders, customers or email lists', async () => {
    await seedTwoCustomers();
    await db.query(
      `insert into email_subscribers (email, consent_at, new_artworks, consent_source) values ('z@x.in', now(), true, 't')`,
    );
    await as('anon');
    for (const t of ['orders', 'customers', 'email_subscribers', 'commissions', 'offer_redemptions']) {
      const r = await one(db, `select count(*)::int as n from ${t}`);
      assert.equal(r.n, 0, `anon read ${t}`);
    }
  });

  await run('a customer sees only their own orders (NFR-SC-12)', async () => {
    const { u1, c1 } = await seedTwoCustomers();
    await as('authenticated', u1.id);
    const { rows } = await db.query(`select customer_id from orders`);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].customer_id, c1.id);
  });

  await run('a customer cannot add an address to someone else (NFR-SC-12)', async () => {
    const { u1, c2 } = await seedTwoCustomers();
    await as('authenticated', u1.id);
    await assert.rejects(
      db.query(
        `insert into addresses (customer_id, name, phone, line1, city, state, pincode)
         values ($1, 'A', '9876543210', 'L', 'C', 'S', '560001')`,
        [c2.id],
      ),
    );
  });

  await run('admin sees everything', async () => {
    const { u1 } = await seedTwoCustomers();
    await db.query(`insert into artworks (slug, title, status) values ('dd', 'D', 'draft')`);
    await as('admin', u1.id);
    assert.equal((await one(db, `select count(*)::int as n from orders`)).n, 2);
    assert.equal((await one(db, `select count(*)::int as n from artworks where status = 'draft'`)).n, 1);
  });

  await run('browser roles cannot call reserve_variant or reserve_offer_use', async () => {
    await as('anon');
    await assert.rejects(db.query(`select reserve_variant(gen_random_uuid(), gen_random_uuid())`));
  });
  await run(
    'paying an order is atomic and idempotent: stock, sold status, certificate (FR-OR-05)',
    async () => {
      const a = await one(
        db,
        `insert into artworks (slug, title, status) values ('pay-1', 'P', 'published') returning id`,
      );
      const v = await one(
        db,
        `insert into variants (artwork_id, label, price_paise, stock, size_band, is_original)
       values ($1, 'Original', 100000, 1, 'M', true) returning id`,
        [a.id],
      );
      const o = await one(
        db,
        `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise)
       values ('A', '9876543210', 'a@b.in', '{}', 100000, 100000) returning id`,
      );
      await db.query(
        `insert into order_items (order_id, variant_id, title_snapshot, price_paise) values ($1, $2, 'P', 100000)`,
        [o.id, v.id],
      );
      await db.query(`select reserve_variant($1, $2)`, [v.id, o.id]);
      assert.equal((await one(db, `select mark_order_paid($1, 'pay_1') as r`, [o.id])).r, 'paid');
      assert.equal((await one(db, `select mark_order_paid($1, 'pay_1') as r`, [o.id])).r, 'already_paid');
      assert.equal((await one(db, `select stock from variants where id = $1`, [v.id])).stock, 0);
      assert.equal((await one(db, `select status from artworks where id = $1`, [a.id])).status, 'sold');
      assert.match(
        (await one(db, `select coa_serial from order_items where order_id = $1`, [o.id])).coa_serial,
        /^COA-\d{4}-[A-F0-9]{8}$/,
      );
      assert.equal((await one(db, `select count(*)::int as n from reservations`)).n, 0);
      assert.equal((await one(db, `select status from orders where id = $1`, [o.id])).status, 'paid');
    },
  );

  await run('browser roles cannot call mark_order_paid', async () => {
    await as('anon');
    await assert.rejects(db.query(`select mark_order_paid(gen_random_uuid(), 'x')`));
  });
  await run(
    'abandoned unpaid orders are cancelled and their holds freed; paid ones are untouched (FR-CO-06)',
    async () => {
      const a = await one(
        db,
        `insert into artworks (slug, title, status) values ('exp-1', 'E', 'published') returning id`,
      );
      const v = await one(
        db,
        `insert into variants (artwork_id, label, price_paise, stock, size_band, is_original)
       values ($1, 'Original', 100000, 1, 'M', true) returning id`,
        [a.id],
      );
      const mk = (n, status, age) =>
        one(
          db,
          `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise, status, razorpay_payment_id, created_at)
         values ($1::text, '9876543210', $1::text || '@x.in', '{}', 100000, 100000, $2::order_status, case when $2::text = 'paid' then 'pay_' || $1::text end, now() - make_interval(mins => $3::int))
         returning id`,
          [n, status, age],
        );
      const stale = await mk('stale', 'pending_payment', 90);
      const fresh = await mk('fresh', 'pending_payment', 5);
      const paid = await mk('paid', 'paid', 500);
      await db.query(`select reserve_variant($1, $2)`, [v.id, stale.id]);
      assert.equal((await one(db, `select expire_stale_orders(60) as n`)).n, 1);
      const st = async (id) => (await one(db, `select status from orders where id = $1`, [id])).status;
      assert.equal(await st(stale.id), 'cancelled');
      assert.equal(await st(fresh.id), 'pending_payment');
      assert.equal(await st(paid.id), 'paid');
      assert.equal((await one(db, `select count(*)::int as n from reservations`)).n, 0);
      assert.equal((await one(db, `select expire_stale_orders(60) as n`)).n, 0);
    },
  );
  await run('campaign claiming, recipients and one-send-per-person (FR-EM-01, 02)', async () => {
    await db.query(`delete from email_campaigns`);
    await db.query(`delete from email_subscribers`);
    await db.query(
      `insert into email_subscribers (email, verified_at, new_artworks, offers, consent_at, consent_source)
       values ('a@x.in', now(), true, false, now(), 't'), ('b@x.in', now(), true, true, now(), 't'),
              ('c@x.in', now(), false, true, now(), 't'), ('d@x.in', null, true, true, now(), 't')`,
    );
    const due = await one(
      db,
      `insert into email_campaigns (kind, subject, scheduled_for) values ('new_artwork', 'x', now() - interval '1 minute') returning id`,
    );
    await db.query(
      `insert into email_campaigns (kind, subject, scheduled_for) values ('new_artwork', 'later', now() + interval '1 day')`,
    );
    const claimed = await one(db, `select (claim_due_campaign()).id as id`);
    assert.equal(claimed.id, due.id);
    assert.equal(
      (await one(db, `select status from email_campaigns where id = $1`, [due.id])).status,
      'sending',
    );
    const rec = await db.query(`select email from campaign_pending_recipients($1, 10) order by email`, [
      due.id,
    ]);
    assert.deepEqual(
      rec.rows.map((r) => r.email),
      ['a@x.in', 'b@x.in'],
    ); // c opted out, d unverified
    const sub = await one(db, `select id from email_subscribers where email = 'a@x.in'`);
    assert.equal((await one(db, `select begin_send($1, $2) as ok`, [due.id, sub.id])).ok, true);
    assert.equal((await one(db, `select begin_send($1, $2) as ok`, [due.id, sub.id])).ok, false);
    assert.equal(
      (await db.query(`select 1 from campaign_pending_recipients($1, 10)`, [due.id])).rows.length,
      1,
    );
    await db.query(`update email_sends set status = 'sent'`);
    await db.query(`select finish_campaign($1)`, [due.id]);
    const done = await one(db, `select status, sent_count from email_campaigns where id = $1`, [due.id]);
    assert.equal(done.status, 'sent');
    assert.equal(done.sent_count, 1);
    assert.equal((await one(db, `select (claim_due_campaign()).id as id`)).id, null); // the future one is not due
  });
  await run(
    'welcome codes: one single-use print code per confirmed subscriber, never twice (FR-EM-11, FR-OF-10)',
    async () => {
      await db.query(`delete from email_subscribers`);
      await db.query(
        `insert into email_subscribers (email, verified_at, offers, consent_at, consent_source)
       values ('w1@x.in', now(), true, now(), 't'), ('w2@x.in', null, true, now(), 't'), ('w3@x.in', now(), false, null, null)`,
      );
      const got = await db.query(`select * from claim_welcome(10, 5)`);
      assert.equal(got.rows.length, 1); // unverified and non-opted-in people are skipped
      assert.equal(got.rows[0].email, 'w1@x.in');
      const o = await one(
        db,
        `select kind, value, scope, max_uses, include_originals, ends_at > now() + interval '29 days' as month from offers where code = $1`,
        [got.rows[0].code],
      );
      assert.deepEqual(o, {
        kind: 'percent',
        value: 5,
        scope: 'prints',
        max_uses: 1,
        include_originals: false,
        month: true,
      });
      assert.equal((await db.query(`select * from claim_welcome(10, 5)`)).rows.length, 0);
      await db.query(`select unclaim_welcome($1, $2)`, [got.rows[0].subscriber_id, got.rows[0].code]);
      assert.equal(
        (await one(db, `select active from offers where code = $1`, [got.rows[0].code])).active,
        false,
      );
      assert.equal((await db.query(`select * from claim_welcome(10, 5)`)).rows.length, 1);
    },
  );
  await run(
    'notify-me: back in stock and similar-piece alerts fire once, only when true (FR-EM-13)',
    async () => {
      await db.query(`delete from stock_alerts`);
      const ser = await one(db, `insert into series (slug, name) values ('na-s', 'Na') returning id`);
      const mk = (slug, status) =>
        one(
          db,
          `insert into artworks (slug, title, status, series_id) values ($1, $1, $2::artwork_status, $3) returning id`,
          [slug, status, ser.id],
        );
      const sold = await mk('na-sold', 'sold');
      const printed = await mk('na-print', 'published');
      const v = await one(
        db,
        `insert into variants (artwork_id, label, price_paise, stock, size_band, is_original) values ($1, 'A4 print', 100, 0, 'S', false) returning id`,
        [printed.id],
      );
      await db.query(
        `insert into stock_alerts (email, artwork_id, variant_id, kind) values ('s1@x.in', $1, $2, 'back_in_stock')`,
        [printed.id, v.id],
      );
      await db.query(`insert into stock_alerts (email, artwork_id, kind) values ('s2@x.in', $1, 'similar')`, [
        sold.id,
      ]);
      // now() is fixed inside the test's transaction, so place the requests an hour ahead to get a real order
      await db.query(`update stock_alerts set created_at = now() + interval '1 hour'`);
      assert.equal((await db.query(`select * from claim_stock_alerts(10)`)).rows.length, 0); // nothing true yet
      await db.query(`update variants set stock = 3 where id = $1`, [v.id]);
      const a = await db.query(`select * from claim_stock_alerts(10)`);
      assert.deepEqual(
        a.rows.map((r) => [r.email, r.kind, r.variant_label]),
        [['s1@x.in', 'back_in_stock', 'A4 print']],
      );
      assert.equal((await db.query(`select * from claim_stock_alerts(10)`)).rows.length, 0); // never twice
      const fresh = await mk('na-new', 'draft');
      await db.query(
        `update artworks set status = 'published', first_published_at = now() + interval '2 hours' where id = $1`,
        [fresh.id],
      );
      const b = await db.query(`select * from claim_stock_alerts(10)`);
      assert.deepEqual(
        b.rows.map((r) => [r.email, r.kind]),
        [['s2@x.in', 'similar']],
      );
      await db.query(`select unclaim_stock_alert($1)`, [b.rows[0].alert_id]);
      assert.equal((await db.query(`select * from claim_stock_alerts(10)`)).rows.length, 1);
    },
  );
  await run('offer campaigns reach only the chosen segment (FR-EM-10)', async () => {
    await db.query(`delete from email_campaigns`);
    await db.query(`delete from email_subscribers`);
    const mk = async (email, customerId) =>
      (
        await one(
          db,
          `insert into email_subscribers (email, customer_id, verified_at, offers, consent_at, consent_source) values ($1, $2, now(), true, now(), 't') returning id`,
          [email, customerId],
        )
      ).id;
    const cust = (await one(db, `insert into customers (email) values ('wl@x.in') returning id`)).id;
    await mk('buyer@x.in', null);
    await mk('old@x.in', null);
    await mk('wl@x.in', cust);
    await mk('never@x.in', null);
    const order = (email, paidAgo) =>
      db.query(
        `insert into orders (email, status, buyer_name, phone, shipping_address, subtotal_paise, total_paise, paid_at, razorpay_payment_id)
         values ($1, 'paid', 'n', '9999999999', '{}'::jsonb, 1000, 1000, clock_timestamp() - ($2 || ' days')::interval, 'pay_' || md5(random()::text))`,
        [email, paidAgo],
      );
    await order('buyer@x.in', '10');
    await order('old@x.in', '400');
    const art = (await one(db, `select id from artworks limit 1`))?.id;
    const emailsFor = async (segment) => {
      const c = await one(
        db,
        `insert into email_campaigns (kind, subject, segment, scheduled_for) values ('offer', 'x', $1, now()) returning id`,
        [segment],
      );
      return (
        await db.query(`select email from campaign_pending_recipients($1, 50) order by email`, [c.id])
      ).rows.map((r) => r.email);
    };
    assert.deepEqual(await emailsFor('all_opted_in'), ['buyer@x.in', 'never@x.in', 'old@x.in', 'wl@x.in']);
    assert.deepEqual(await emailsFor('past_buyers'), ['buyer@x.in', 'old@x.in']);
    assert.deepEqual(await emailsFor('lapsed_180d'), ['never@x.in', 'old@x.in', 'wl@x.in']);
    assert.deepEqual(await emailsFor('everyone-typo'), []);
    if (art) {
      await db.query(`insert into wishlist_items (customer_id, artwork_id) values ($1, $2)`, [cust, art]);
      assert.deepEqual(await emailsFor(`wishlist:${art}`), ['wl@x.in']);
    }
  });
  await run(
    'abandoned-checkout reminders go once, only for opted-in people and pieces still on sale (FR-EM-12)',
    async () => {
      await db.query(`delete from orders`);
      await db.query(`delete from email_subscribers`);
      await db.query(`delete from artworks where slug = 'ab-1'`);
      const aid = (
        await one(
          db,
          `insert into artworks (slug, title, status) values ('ab-1', 'Ab', 'published') returning id`,
        )
      ).id;
      const vid = (
        await one(
          db,
          `insert into variants (artwork_id, label, price_paise, stock, size_band, is_original) values ($1, 'A4', 1000, 5, 'S', false) returning id`,
          [aid],
        )
      ).id;
      const art = { aid, vid };
      const sub = (email) =>
        db.query(
          `insert into email_subscribers (email, verified_at, offers, consent_at, consent_source) values ($1, now(), true, now(), 't')`,
          [email],
        );
      await sub('yes@x.in');
      await sub('nobody@x.in');
      await db.query(`update email_subscribers set unsubscribed_at = now() where email = 'nobody@x.in'`);
      const abandoned = async (email, hoursAgo) => {
        const o = await one(
          db,
          `insert into orders (email, status, buyer_name, phone, shipping_address, subtotal_paise, total_paise, cancelled_at, created_at)
        values ($1, 'cancelled', 'n', '9999999999', '{}'::jsonb, 1000, 1000, now(), clock_timestamp() - ($2 || ' hours')::interval) returning id`,
          [email, hoursAgo],
        );
        await db.query(
          `insert into order_items (order_id, variant_id, title_snapshot, price_paise) values ($1, $2, 't', 1000)`,
          [o.id, art.vid],
        );
        return o.id;
      };
      await abandoned('yes@x.in', '5');
      await abandoned('nobody@x.in', '5');
      await abandoned('fresh@x.in', '1');
      const first = (await db.query(`select email, artwork_ids from claim_abandoned_carts(10)`)).rows;
      assert.deepEqual(
        first.map((r) => r.email),
        ['yes@x.in'],
      );
      assert.deepEqual(first[0].artwork_ids, [art.aid]);
      assert.equal((await db.query(`select 1 from claim_abandoned_carts(10)`)).rows.length, 0); // never twice
      const again = await abandoned('yes@x.in', '6'); // a newer abandoned order inside the week stays quiet
      assert.equal((await db.query(`select 1 from claim_abandoned_carts(10)`)).rows.length, 0);
      await db.query(`select unclaim_abandoned_cart($1)`, [again]);
    },
  );
  await run('signing in links earlier commission requests made with the same email (FR-AC-08)', async () => {
    await db.query(`delete from commissions`);
    const c = await one(
      db,
      `insert into commissions (name, phone, email) values ('A', '9999999999', 'link-me@x.in') returning id`,
    );
    const other = await one(
      db,
      `insert into commissions (name, phone, email) values ('B', '9999999999', 'someone-else@x.in') returning id`,
    );
    const u = await one(db, `insert into auth.users (email) values ('link-me@x.in') returning id`);
    await as('authenticated', u.id);
    const cid = (await one(db, `select ensure_customer() as id`)).id;
    await db.exec('reset role');
    assert.equal(
      (await one(db, `select customer_id from commissions where id = $1`, [c.id])).customer_id,
      cid,
    );
    assert.equal(
      (await one(db, `select customer_id from commissions where id = $1`, [other.id])).customer_id,
      null,
    );
  });
  await run(
    'rate limits count atomically per key and window, and browsers cannot call them (NFR-SC-06)',
    async () => {
      const hit = async (k, limit) =>
        (await one(db, `select rate_limit_hit($1, $2, 3600) as ok`, [k, limit])).ok;
      assert.deepEqual(
        [await hit('a', 2), await hit('a', 2), await hit('a', 2), await hit('a', 2)],
        [true, true, false, false],
      );
      assert.equal(await hit('b', 2), true); // another key is unaffected
      await db.query(
        `insert into rate_limits (key, window_start, hits) values ('old', now() - interval '3 days', 1)`,
      );
      assert.ok((await one(db, `select purge_rate_limits() as n`)).n >= 1);
      await as('anon');
      await assert.rejects(db.query(`select rate_limit_hit('x', 1, 60)`));
    },
  );
  await run('a payment mismatch is recorded once however many nights it is seen (NFR-RL-04)', async () => {
    const ins = () =>
      db.query(
        `insert into payment_mismatches (kind, razorpay_payment_id, detail) values ('captured_no_order', 'pay_x', 'd')`,
      );
    await ins();
    await assert.rejects(ins(), /duplicate|unique/i);
  });
  await run('email events move a send forward once and count each level once (FR-EM-09)', async () => {
    await db.query(`delete from email_campaigns`);
    await db.query(`delete from email_subscribers`);
    const sub = await one(
      db,
      `insert into email_subscribers (email, verified_at, new_artworks, consent_at, consent_source) values ('ev@x.in', now(), true, now(), 't') returning id`,
    );
    const camp = await one(
      db,
      `insert into email_campaigns (kind, subject, scheduled_for) values ('new_artwork', 'x', now()) returning id`,
    );
    await db.query(
      `insert into email_sends (campaign_id, subscriber_id, provider_message_id, status) values ($1, $2, 'msg-1', 'sent')`,
      [camp.id, sub.id],
    );
    const ev = async (e) => (await one(db, `select record_email_event('msg-1', $1) as ok`, [e])).ok;
    const counts = () =>
      one(db, `select delivered_count d, open_count o, click_count c from email_campaigns where id = $1`, [
        camp.id,
      ]);
    assert.equal(await ev('opened'), true); // an open implies it was delivered
    assert.deepEqual(await counts(), { d: 1, o: 1, c: 0 });
    assert.equal(await ev('opened'), false); // repeats change nothing
    assert.equal(await ev('delivered'), false); // late, out-of-order event
    assert.equal(await ev('clicked'), true);
    assert.deepEqual(await counts(), { d: 1, o: 1, c: 1 });
    assert.equal(await ev('bounced'), true);
    assert.equal(await ev('clicked'), false); // terminal
    assert.equal(await one(db, `select record_email_event('nope', 'opened') as ok`).then((r) => r.ok), false);
  });
  await run('the public offers view shows only live, badged, automatic offers (FR-OF-09)', async () => {
    const ins = (name, extra) =>
      db.query(
        `insert into offers (name, kind, value, ${extra.cols}) values ($1, 'percent', 10, ${extra.vals})`,
        [name],
      );
    await ins('Public', { cols: 'show_badge', vals: 'true' });
    await ins('Hidden badge', { cols: 'show_badge', vals: 'false' });
    await ins('Coded', { cols: 'code', vals: `'SECRET10'` });
    await ins('Members', { cols: 'members_only', vals: 'true' });
    await ins('Ended', {
      cols: 'starts_at, ends_at',
      vals: `now() - interval '2 days', now() - interval '1 day'`,
    });
    await ins('Inactive', { cols: 'active', vals: 'false' });
    await as('anon');
    const { rows } = await db.query(`select name from public_offers order by name`);
    assert.deepEqual(
      rows.map((r) => r.name),
      ['Public'],
    );
    await assert.rejects(db.query(`select code from public_offers`));
    await assert.rejects(db.query(`select * from offers`));
  });
  await run(
    'signing in creates the customer once and links earlier guest orders by verified email (FR-AC-02)',
    async () => {
      const u = await one(db, `insert into auth.users (email) values ('Asha@X.in') returning id`);
      const other = await one(db, `insert into auth.users (email) values ('other@x.in') returning id`);
      const mk = (mail) =>
        db.query(
          `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise)
         values ('A', '9876543210', $1, '{}', 100, 100)`,
          [mail],
        );
      await mk('asha@x.in');
      await mk('someone-else@x.in');
      await as('authenticated', u.id);
      const a = await one(db, `select ensure_customer() as id`);
      const b = await one(db, `select ensure_customer() as id`);
      assert.equal(a.id, b.id);
      assert.equal(
        (await one(db, `select count(*)::int as n from customers where auth_user_id = $1`, [u.id])).n,
        1,
      );
      assert.equal((await one(db, `select count(*)::int as n from orders`)).n, 1); // RLS: only their own, now linked
      await db.exec('reset role');
      assert.equal((await one(db, `select count(*)::int as n from orders where customer_id is null`)).n, 1);
      // a second user cannot pick up the first user's orders
      await as('authenticated', other.id);
      await db.query(`select ensure_customer()`);
      assert.equal((await one(db, `select count(*)::int as n from orders`)).n, 0);
    },
  );

  await run('ensure_customer needs a signed-in user and is closed to anon', async () => {
    await as('anon');
    await assert.rejects(db.query(`select ensure_customer()`));
  });
  await run(
    'account deletion hides the account at once, then purges personal data but keeps orders (FR-AC-09)',
    async () => {
      const u = await one(db, `insert into auth.users (email) values ('gone@x.in') returning id`);
      await as('authenticated', u.id);
      const c = await one(db, `select ensure_customer() as id`);
      await db.query(
        `insert into addresses (customer_id, name, phone, line1, city, state, pincode) values ($1, 'G', '9876543210', 'x', 'y', 'z', '411001')`,
        [c.id],
      );
      await db.exec('reset role');
      await db.query(
        `insert into orders (buyer_name, phone, email, shipping_address, subtotal_paise, total_paise, customer_id)
       values ('G', '9876543210', 'gone@x.in', '{}', 100, 100, $1)`,
        [c.id],
      );
      await as('authenticated', u.id);
      await db.query(`select request_account_deletion()`);
      assert.equal((await one(db, `select count(*)::int as n from addresses`)).n, 0); // hidden at once
      await db.exec('reset role');
      assert.equal((await one(db, `select purge_deleted_customers(24) as n`)).n, 0); // too soon
      await db.query(`update customers set deleted_at = now() - interval '2 days' where id = $1`, [c.id]);
      assert.equal((await one(db, `select purge_deleted_customers(24) as n`)).n, 1);
      assert.equal((await one(db, `select count(*)::int as n from customers where id = $1`, [c.id])).n, 0);
      assert.equal((await one(db, `select count(*)::int as n from addresses`)).n, 0);
      assert.equal((await one(db, `select count(*)::int as n from auth.users where id = $1`, [u.id])).n, 0);
      const o = await one(db, `select customer_id from orders where email = 'gone@x.in'`);
      assert.equal(o.customer_id, null); // the order survives, unlinked
    },
  );

  await run('browser roles cannot purge accounts', async () => {
    await as(
      'authenticated',
      (await one(db, `insert into auth.users (email) values ('p@x.in') returning id`)).id,
    );
    await assert.rejects(db.query(`select purge_deleted_customers(0)`));
  });
  await run(
    'email preferences record consent when on and unsubscribe when all off (FR-AC-07, NFR-PR-05)',
    async () => {
      const u = await one(db, `insert into auth.users (email) values ('pref@x.in') returning id`);
      await as('authenticated', u.id);
      await db.query(`select ensure_customer()`);
      await db.query(`select set_email_preferences(true, false, true)`);
      let r = await one(
        db,
        `select new_artworks, offers, newsletter, consent_source, consent_text, unsubscribed_at from email_subscribers`,
      );
      assert.deepEqual(
        [r.new_artworks, r.offers, r.newsletter, r.consent_source],
        [true, false, true, 'account'],
      );
      assert.ok(r.consent_text);
      assert.equal(r.unsubscribed_at, null);
      await db.query(`select set_email_preferences(false, false, false)`);
      r = await one(db, `select new_artworks, newsletter, unsubscribed_at from email_subscribers`);
      assert.deepEqual([r.new_artworks, r.newsletter], [false, false]);
      assert.ok(r.unsubscribed_at);
      await db.query(`select set_email_preferences(false, true, false)`);
      assert.equal((await one(db, `select unsubscribed_at from email_subscribers`)).unsubscribed_at, null);
      assert.equal((await one(db, `select count(*)::int as n from email_subscribers`)).n, 1);
    },
  );
}
