# ANTARYA Product Analytics Setup Guide

## Accounts and regions

Sign in under your own accounts. In each workspace create or select **ANTARYA Store Intelligence** and a separate **ANTARYA Store Intelligence Dev** project. Keep the selected data residency consistent with your institution’s requirements. Finish any provider verification or authorization in the provider’s own interface.

| Provider | SDK package | Browser setting | Verify in |
| --- | --- | --- | --- |
| Mixpanel | mixpanel-browser | Project token and project API host | Events |
| Amplitude | @amplitude/analytics-browser | Project API key and US or EU server zone | User Lookup and Event Stream |
| PostHog | posthog-js | Project token and US or EU ingestion host | Activity and live events |

[Mixpanel JavaScript SDK](https://docs.mixpanel.com/docs/tracking-methods/sdks/javascript) · [Amplitude Browser SDK](https://amplitude.com/docs/sdks/analytics/browser/browser-sdk-2/get-started) · [PostHog JavaScript SDK](https://posthog.com/docs/libraries/js)

## Configuration

Run npm ci from client. Use the local client/.env.local file for development. Development SDKs read only the variables with the _DEV suffix. Use the unsuffixed variables below in the production environment of the antarya-store Vercel project. Vite reads them at build time, so redeploy the frontend after changing a project key or region. Browser project tokens identify ingestion projects. Keep personal API keys, service accounts, and database secrets in their authorized systems.

| Variable | Value |
| --- | --- |
| VITE_MIXPANEL_TOKEN | Mixpanel production project token |
| VITE_MIXPANEL_API_HOST | https://api.mixpanel.com, https://api-eu.mixpanel.com, or https://api-in.mixpanel.com |
| VITE_AMPLITUDE_API_KEY | Amplitude production project API key |
| VITE_AMPLITUDE_SERVER_ZONE | US or EU |
| VITE_POSTHOG_KEY | PostHog production project token |
| VITE_POSTHOG_HOST | https://us.i.posthog.com or https://eu.i.posthog.com |
| VITE_POSTHOG_ENABLE_PUBLIC_REPLAY | false by default. Enable after reviewing the public landing-page privacy controls and project sampling |
| VITE_POSTHOG_ENABLE_PUBLIC_HEATMAPS | false by default. Enable only for the public landing page |

Set equivalent _DEV keys for local use. In Vercel, use the Preview scope for the _DEV keys and set VITE_VERCEL_ENV=preview if system environment variables are unavailable to the build. Render uses its existing MongoDB, authentication, and CORS configuration. The browser SDKs only use frontend project keys. Deploy the updated Express server before checking repeat-purchase and customer-segment events.

Keep automated form, click, network, URL, and replay enrichment disabled in the project settings except for the explicitly scoped PostHog features. The PostHog client excludes private screens and form content, masks text and inputs, and drops network recording payloads. Confirm privacy by inspecting a recording from the public landing page before enabling playback for a demo. Use POSTHOG live events for authenticated checkout rather than recording customer forms. [PostHog replay privacy](https://posthog.com/docs/session-replay/privacy)

## Dashboard recipes

Use production only for live metrics. Exclude Analytics Connection Test and restrict active users to events with a shop_id. Use a date filter across cards. Exclude anonymous traffic for store metrics and filter invoice_id or customer_id where applicable.

### Mixpanel · ANTARYA Product Analytics

- Add Insights cards for active owners by day, month and selected range using unique user_id on Page Viewed. Add activity by route, Bill Generated event totals and sum(amount), and breakdowns on payment_method. For product engagement, rank Product Viewed and matched Product Searched by product_id.
- Build a customer journey funnel from User Logged In to Dashboard Viewed to Sale Started to Bill Generated. Build product discovery from Product Searched to Product Viewed to Product Added To Cart. Build billing conversion from Sale Started to Bill Generated to Payment Completed. Exclude Udhaar from any paid checkout conversion denominator where appropriate.
- Use Retention from Bill Generated to Bill Generated for owner reorder activity. Use Repeat Purchase and Bill Generated with a customer_id for buyer repeat purchase rates. A shop returning and a buyer returning are different metrics.
- Create activity cohorts for owners based on first login, repeat billing, at least one High Value customer invoice, and no billing in the selected inactivity window. For buyer-level analysis use customer_id in reports. CRM has the authoritative buyer segments and their current recency.

### Amplitude · ANTARYA Product Analytics

- Add Event Segmentation cards for owner activity, revenue, purchase frequency, viewed and searched products, and new versus returning owners. Create lifecycle and billing retention charts using Bill Generated as start and return.
- Save the requested feature-adoption funnel Page Viewed → Product Searched → Product Added → Bill Generated → Payment Completed. Product Added is catalog creation. Save the checkout funnel with Product Added To Cart as the third step to measure shopper-to-bill conversion.
- Create a checkout experiment comparison using Experiment Exposed as the entry event. Compare Checkout Completed by checkout_variant, and use duration_ms on Checkout Completed for checkout time. Use the same PostHog assignments across projects. [Amplitude experiment analysis](https://amplitude.com/docs/feature-experiment/analysis-view)
- Create behavioral cohorts for first login, repeated billing, High Value-linked invoices, and inactivity. For buyer-level grouping use the customer_id event property in supported reports.

### PostHog · ANTARYA Product Analytics

- Add Trends cards for Page Viewed by route, active owners, product actions, Bill Generated, payment-method mix, inventory changes, and Customer Profile Viewed. The built-in Web analytics uses the SDK's reserved $pageview signal with a query-free URL. Use Page Viewed when comparing event counts across providers. [PostHog Web analytics](https://posthog.com/docs/web-analytics/start-here)
- Build the funnel User Logged In → Dashboard Viewed → Page Viewed filtered to /sale → Bill Generated → Payment Completed. End the paid funnel with a payment event and review Udhaar in a separate breakdown.
- Review sampled public landing recordings and heatmaps only if the two optional app settings are enabled and the project supports them. Protected routes stay outside this recording scope.

## Quick Sale experiment

Run the revised checkout under a new PostHog experiment and use fresh exposures. The original experiment contains earlier layouts and may include shops exposed to both variants.

1. Create **ANTARYA Quick Sale Customer Selection v2**. Set the flag key to `antarya-quick-sale-checkout-v2` and use `control` and `test` at 50/50 for eligible authenticated shops. Keep each shop on its assigned variant for the run. Check the event payloads in Dev before launching for live shops.
2. Keep Control on the existing two-stage buyer selection. Test uses one buyer selector and optional search by name or mobile number. Both versions add items directly and use the same validation, prices, payment choices, and invoice API. The former multi-product confirmation step should be evaluated in its own experiment.
3. In **Inclusion criteria**, choose the custom exposure event `Experiment Exposed`. Filter it to `experiment_key = antarya-quick-sale-checkout-v2` if the editor offers exposure filters. The app emits this event once per assigned cart at the first product addition, with the variant property PostHog uses for custom exposure. A cart started before assignment proceeds with the standard layout and stays out of the experiment. The local preview switch is for layout checks.
4. Use a funnel with exposure as the first step and `Checkout Completed` as the outcome. If PostHog inserts the exposure step automatically, add the outcome as the next step. Filter the outcome to `experiment_key = antarya-quick-sale-checkout-v2`. Measure the share of exposed shops with at least one saved checkout within the chosen conversion window. Start with a same-day window for a checkout flow and agree on it before launch.
5. Add median `duration_ms` on `Checkout Completed` as a secondary metric. To diagnose the buyer picker specifically, use median `duration_ms` on `Checkout Buyer Selected` and report the number of recorded selections per arm. This event measures from first interaction with the buyer controls to the first saved-customer choice, so it describes observed selections. Keep completion and abandonment in view for attempts that did not reach a selection. Measure save failures separately. Filter by the same experiment key and date range. Convert milliseconds to seconds for reporting.
6. In **Analytics Setup**, check whether the current shop has a usable assignment. Then in PostHog **Activity**, inspect an assigned cart for each arm. Exposure and completion should have the same shop identity, `checkout_id`, variant, and experiment key. Compare attempt counts with a separate product analytics report if needed. Check that shop assignments remain stable across reloads before collecting live traffic. Use PostHog's sample-size calculation and interpret the completion rate with its uncertainty.

[PostHog experiment setup](https://posthog.com/docs/experiments/creating-an-experiment) · [Custom exposure guidance](https://posthog.com/handbook/engineering/posthog-com/running-experiments) · [Sample size and duration](https://posthog.com/docs/experiments/sample-size-running-time)

## Counter POS pilot for one shop

Open Counter POS from an authenticated Owner Portal session on Vercel or in a local Vite session. The pilot starts Off. Select a round to opt in. The hosted pilot sends events to the production PostHog project, while local Vite uses the PostHog Dev project. Run equal tasks on both counters and swap the variants in Round 2 while keeping the cashier, device, product, and task fixed. Inspect `POS Checkout Started` and `POS Checkout Completed` in the corresponding PostHog project's Activity. Use the common `checkout_id` to match attempts and completion, and compare completion counts and median duration by `counter_id`, `checkout_variant`, and `pilot_round`. The pilot compares observed checkout performance in one shop. The Quick Sale experiment measures the effect across independently assigned shops.

## Fixed Counter POS experiment demonstration

On the signed-in Counter POS page, choose **Fixed A/B experiment** from **Pilot round**. Counter 1 always shows A and Counter 2 always shows B. Selecting this mode registers the two counters as shop-scoped `pos_counter` groups in PostHog without saving a bill. Run one labeled test bill per counter in the target PostHog project so the two event names are available in its event picker.

1. Create an experiment with the key `antarya-counter-pos-stable-v1` and variants `control` and `test`. On **Variant rollout**, choose **pos_counter** as the participant type. Verify the project supports PostHog Group Analytics and that the group appeared before launching.
2. Choose **Custom event ? POS Counter Experiment Exposed** for exposure. ANTARYA assigns the variants and sends the PostHog variant property and counter group on each exposure. The experiment's 50/50 setting describes the two fixed groups in this demo.
3. Use **POS Counter Experiment Completed** as the funnel's final event. For speed, use **Percentile ? POS Counter Experiment Completed ? duration_ms ? P50**. Keep multiple variants excluded and include test accounts only for the demo.
4. Launch, then start fresh bills in **Fixed A/B experiment** mode on each counter. In Activity, check that exposure and completion have the same `checkout_id` and the same `pos_counter` group. The exposure should carry `$feature/antarya-counter-pos-stable-v1` as `control` or `test`.

With one counter per arm, this demonstrates the experiment wiring. The fixed counter differences can affect checkout time, and the experiment has too few independent groups to establish a winner. For a comparison within each counter, run the crossover pilot using Round 1 and Round 2.

[PostHog group analytics](https://posthog.com/docs/product-analytics/group-analytics) ? [Custom experiment exposure](https://posthog.com/docs/experiments/exposures#setting-up-custom-exposure)

## Feature boundaries for the test

| Feature area | What the checkout experiment exercises |
| --- | --- |
| Quick Sale | Both arms use the same cart and invoice flow. The buyer picker is the treatment. |
| Counter POS | Use its opt-in counter pilot and analyze the paired rounds separately. |
| Customer records and Udhaar | Verify that the same buyer is linked in both arms and a credit bill updates the correct balance. |
| Inventory and receipts | Verify that a completed sale deducts stock once and produces one invoice, including after a retry. |
| Cash, UPI, and Payment Manager | Keep payment methods available in both arms. A QR opening or paid payment alone does not count as a saved checkout. |
| Onboarding and analytics | Verify the authenticated shop assignment and the PostHog project before testing. |
| Financial reports, inventory planning, suggestions, assistant features, and subscriptions | These features are outside the treatment. Use their own outcome if running an experiment on any of them. |

For one-shop timing, keep the cashier, task, cart contents, and payment method comparable across both variants. Report the count of attempted and completed tasks alongside timing, and avoid pooling pilot attempts with the independently randomized shop experiment.

## Verification

Open Analytics Setup and send one connection test. Check the event in each project’s live view. Then sign in with a labeled test shop, open Dashboard, search for a known product, add it to the cart, record a Cash bill for that shop’s test buyer, and create another bill for the same buyer. Check billing and customer events in each project. Compare the same event_id, invoice_id and owner identity across vendors. Check that the first invoice yields Customer Created, the second yields Repeat Purchase, and an Udhaar bill yields no Payment Completed event. Repeat a checkout request with its original request ID and confirm a single invoice. Confirm privacy by inspecting the outgoing payload and check the original invoice in CRM.

Vendor sign-in, project provisioning, regional selection, keys, saved dashboards, and live experiment activation require access to the owner’s projects. Code and dashboard recipes alone provide no evidence of vendor delivery or experiment results.
