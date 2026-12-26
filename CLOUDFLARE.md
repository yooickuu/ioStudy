# ioStudy on Cloudflare

Production https://iostudy.bakdaulet-yer.workers.dev

Run `npm run deploy` to build and deploy. Wrangler must be authenticated.
Secrets are stored in Wrangler Secrets. The private local backup is
`data/cloudflare-secrets.json`, ignored by Git. Never commit or share it.
Copy only OWNER_KEY into Settings → Data → Owner access on each installed PWA.
The owner key is stored locally and is required in addition to the HttpOnly session cookie.
This deployment is restricted to owner testing. It does not guarantee Kazakhstan data residency.

To migrate, export data in the old GitHub Pages application, then restore that JSON
under Settings → Data in the new application. Restore replaces local data only
after confirmation. Reconnect Moodle and enable notifications on the new origin.
Old Moodle events are imported as calendar-file events until reconnection.
Neither IndexedDB nor push subscriptions transfer automatically between origins.
Keep the old application until migration is confirmed.

SQLite-backed Durable Objects store the minimal synchronization state and encrypted
calendar URL and push subscription. Profile and theme are excluded from upload.
Language is retained only for notification messages.
Alarms schedule calendar refresh every 15 minutes, due reminders and daily expansion
of the reminder horizon. Runtime delays and free-plan limits can delay execution.
Notification claims are persisted before submission to prevent duplicate sends
on alarm retry. An ambiguous network failure can therefore lose a notification.
External push delivery is not guaranteed, and requires a valid browser subscription.

Free-plan quotas apply. No paid resources were enabled. Real Moodle connection
and delivery to a physical iPhone require the owner's test through the application.
