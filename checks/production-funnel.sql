-- Last 7 days, UTC. Only matched, non-QA submissions to the song maker.
-- A retry of the client-side mix reuses its existing job. No new upload.
WITH events AS (
  SELECT name, path, json_extract(props,'$.attempt_id') attempt,
         json_extract(props,'$.job_id') job
  FROM shipsite_events
  WHERE datetime(at) >= datetime('now','-7 days') AND json_valid(props)
    AND name IN ('upload_submitted','upload_accepted','song_first_play','song_play_ended')
    AND coalesce(json_extract(props,'$.probe'),0)=0 AND coalesce(json_extract(props,'$.test'),0)=0
), submitted AS (
  SELECT DISTINCT path,attempt FROM events WHERE name='upload_submitted' AND length(attempt)=16
), accepted AS (
  SELECT DISTINCT path,attempt,job FROM events WHERE name='upload_accepted'
), cohort AS (
  SELECT s.path, s.attempt, a.job, j.status,
    EXISTS(SELECT 1 FROM events p WHERE p.name='song_first_play' AND p.job=a.job) played,
    EXISTS(SELECT 1 FROM events p WHERE p.name='song_play_ended' AND p.job=a.job) ended
  FROM submitted s LEFT JOIN accepted a ON s.attempt=a.attempt AND s.path=a.path
  LEFT JOIN jobs j ON j.id=a.job
)
SELECT path,count(*) submitted,count(job) accepted,count(*) FILTER(WHERE status='working') pending,
  count(*) FILTER(WHERE status='done') completed, sum(played) first_plays, sum(ended) plays_to_end,
  round(100.0*count(job)/count(*),1) upload_pct,
  round(100.0*count(*) FILTER(WHERE status='done')/nullif(count(job),0),1) completion_pct,
  round(100.0*sum(played)/nullif(count(*) FILTER(WHERE status='done'),0),1) first_play_pct
FROM cohort GROUP BY path;

-- Verified production subscription callbacks, grouped by order, no buyer data.
-- A refund without its original charge is an exception, never a sale.
WITH orders AS (
  SELECT order_id, max(tier) tier,
    max(type IN ('order.completed','subscription.payment_succeeded') AND applied=1) paid,
    max(type IN ('refund.succeeded','order.refunded')) refunded,
    max(type='subscription.canceled') canceled
  FROM webhook_events
  WHERE mode='production' AND order_id IS NOT NULL AND route='/api/pay/webhook'
  GROUP BY order_id
), verified AS (
  SELECT o.*,
    EXISTS(SELECT 1 FROM entitlements e WHERE e.provider_order_id=o.order_id
      AND e.provider='waffo' AND e.plan!='free' AND datetime(e.valid_until)>datetime('now')) active,
    EXISTS(SELECT 1 FROM fulfillment_ledger l WHERE l.order_id=o.order_id) ledger
  FROM orders o
)
SELECT tier,paid,refunded,canceled,active,ledger,count(*) orders FROM verified
GROUP BY tier,paid,refunded,canceled,active,ledger;

-- Count requests, not people. Post-login redirects are a separate leg.
-- checkout_opened is the server redirect, not a confirmed payment page view.
SELECT name, coalesce(json_extract(props,'$.traffic'),'legacy') traffic,
  coalesce(json_extract(props,'$.moment'),'unknown') moment,
  json_extract(props,'$.resumed') resumed, json_extract(props,'$.test') test,
  count(*) events
FROM shipsite_events
WHERE datetime(at)>=datetime('now','-7 days') AND json_valid(props)
  AND path='/api/pay/checkout'
  AND name IN ('checkout_requested','checkout_login_required','checkout_session_missing',
               'checkout_error','checkout_opened')
GROUP BY 1,2,3,4,5;
