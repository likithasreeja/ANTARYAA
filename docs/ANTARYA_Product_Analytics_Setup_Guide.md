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

## Checkout experiment

In PostHog create **ANTARYA Quick Sale Checkout Optimization** with key antarya-quick-sale-checkout and variants control and test at 50/50 for eligible authenticated users. Start with the Dev project or a limited eligible cohort. Control keeps the existing two-stage customer chooser. Test combines existing customers and buyer mode into a single selector. Both use the same MongoDB-backed checkout.

Set Checkout Completed as the primary conversion after experiment exposure. Use Bill Generated per started cart, mean duration_ms on Checkout Completed, Bill Save Failed, and Checkout Abandoned as secondary metrics. Match by checkout_id for attempt-level reports and compare checkout_variant. The app emits PostHog’s feature flag exposure when an assigned owner starts a cart. A missing flag keeps the existing checkout and emits no experiment exposure. Demonstrate both arms with assigned Dev accounts. Wait for adequate traffic before interpreting results. [Create a PostHog experiment](https://posthog.com/docs/experiments/creating-an-experiment)

In Mixpanel, use a Funnel from Experiment Exposed to Checkout Completed with a checkout_variant breakdown. Add Insights on duration_ms and Checkout Abandoned with the same variant breakdown and date window.

## Verification

Open Analytics Setup and send one connection test. Check the event in each project’s live view. Then sign in with a labeled test shop, open Dashboard, search for a known product, add it to the cart, record a Cash bill for that shop’s test buyer, and create another bill for the same buyer. Check billing and customer events in each project. Compare the same event_id, invoice_id and owner identity across vendors. Check that the first invoice yields Customer Created, the second yields Repeat Purchase, and an Udhaar bill yields no Payment Completed event. Repeat a checkout request with its original request ID and confirm a single invoice. Confirm privacy by inspecting the outgoing payload and check the original invoice in CRM.

Vendor sign-in, project provisioning, regional selection, keys, saved dashboards, and live experiment activation require access to the owner’s projects. Code and dashboard recipes alone provide no evidence of vendor delivery or experiment results.
