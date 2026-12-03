# ANTARYA Product Analytics Tracking Plan

## Event contract

Mixpanel, Amplitude, and PostHog receive the same canonical event name and allowed product properties from the browser dispatcher. The actor is the authenticated shop owner. ANTARYA has one owner identity per shop, so the internal shop UUID represents both owner and shop across providers. The buyer is a separate pseudonymous customer ID on applicable events. Anonymous traffic uses a session ID and can be excluded from owner-only reports.

Common properties are event_id, event_timestamp, user_id, shop_id when authenticated, environment, app_name, and device_type. SDK transport fields are separate. Properties are explicitly projected in the browser. Email, contact information, free-form search text, URL parameters, token and gateway details, and arbitrary product names stay out of the product-event schema. User-entered categories map to a known category or Other.

| Event | Trigger | Event-specific properties | Mixpanel | Amplitude | PostHog |
| --- | --- | --- | --- | --- | --- |
| Page Viewed | React Router completes a navigation | route | track | track | capture |
| User Signed Up | Registration API succeeds and the owner identity is set | Common properties | track | track | capture |
| User Logged In | Login API succeeds and the owner identity is set | Common properties | track | track | capture |
| User Logged Out | Owner selects logout, before SDK identities reset | Common properties | track | track | capture |
| Dashboard Viewed | The owner dashboard mounts | Common properties | track | track | capture |
| Product Viewed | Owner selects a Quick Sale or Add Stock product, or opens a focused inventory product | product_id, product_category, surface | track | track | capture |
| Product Searched | Catalog search settles for 450 ms. Only a unique catalog match supplies a product ID | product_id, product_category, result_count, query_length, surface | track | track | capture |
| Product Added | Product creation or supported bulk creation succeeds | product_id, product_category, quantity | track | track | capture |
| Product Updated | Product update API succeeds | product_id, product_category, quantity | track | track | capture |
| Product Deleted | Product deletion API succeeds | product_id | track | track | capture |
| Inventory Updated | Stock or product quantity write succeeds | product_id, quantity, product_category, surface | track | track | capture |
| Low Stock Detected | An authenticated inventory read first observes an item at or below its threshold | product_id, product_category, quantity, threshold, surface | track | track | capture |
| Sale Started | The first product is added to an empty Quick Sale cart | checkout_id, checkout_variant | track | track | capture |
| Product Added To Cart | Owner selects an item to add to that cart | checkout_id, product_id, product_category, quantity | track | track | capture |
| Bill Generated | The app receives a committed sale ID from MongoDB. Sample invoices are excluded | invoice_id, customer_id, payment_method, amount, currency, quantity, segment, purchase_count, checkout_id, checkout_variant, duration_ms, surface | track | track | capture |
| Payment Completed | The app observes a fully paid payment or a cash or manually recorded UPI invoice. QR settlements use the payment ID | invoice_id when known, payment_id, payment_method, amount, currency, checkout_id, checkout_variant, surface | track | track | capture |
| Payment Failed | The observed payment record transitions to Failed | payment_id, payment_method, surface | track | track | capture |
| Udhaar Recorded | A committed sale was billed to Udhaar | invoice_id, customer_id, amount, currency, checkout_id, checkout_variant | track | track | capture |
| Invoice Viewed | Owner opens a CRM invoice or explicitly prints or downloads a receipt | invoice_id or payment_id, surface | track | track | capture |
| Customer Created | Customer creation is confirmed by the customer endpoint or by the committed bill’s transaction facts | customer_id, invoice_id, surface | track | track | capture |
| Customer Profile Viewed | A requested CRM profile loads | customer_id, segment, purchase_count | track | track | capture |
| Customer Updated | Customer profile update succeeds | customer_id, surface | track | track | capture |
| Repeat Purchase | A committed invoice is at least the customer’s second actual purchase | invoice_id, customer_id, amount, currency, purchase_count, segment | track | track | capture |
| Customer Segmented | A committed invoice establishes or changes a segment based on purchase history | invoice_id, customer_id, segment, previous_segment, purchase_count | track | track | capture |
| Daily Sales Viewed | Owner opens the dashboard containing the daily sales summary | surface | track | track | capture |
| Revenue Report Viewed | Owner opens the Product Analytics report | surface | track | track | capture |
| Customer Analytics Viewed | Owner selects the CRM Analytics Charts tab | surface | track | track | capture |
| Inventory Report Viewed | Owner opens the Stock report | surface | track | track | capture |
| Experiment Exposed | A checkout starts with a resolved PostHog experiment variant | checkout_id, checkout_variant, experiment_key | track | track | capture |
| Checkout Completed | The Quick Sale invoice commits | checkout_id, invoice_id, checkout_variant, duration_ms | track | track | capture |
| Checkout Abandoned | An unfinished cart is discarded, emptied, or left by navigation when a save is not in progress | checkout_id, checkout_variant, duration_ms, exit_type | track | track | capture |
| Bill Save Failed | The checkout API did not confirm the save to the browser | checkout_id, checkout_variant | track | track | capture |
| Analytics Connection Test | Owner presses the connection-test button in Analytics Setup | surface | track | track | capture |

## Delivery and interpretation

- Mixpanel and PostHog receive a deterministic UUID derived from the shared event ID. Amplitude receives the shared event ID as its insert ID. The browser remembers recent receipt and payment event keys across reloads in the same tab. Bill timestamps and purchase facts come from the saved sale.
- PostHog also receives its reserved $pageview signal for built-in Web analytics. Its URL comes from the same allowlisted route. Use the canonical Page Viewed event for cross-provider product reports.
- Direct Cash and UPI checkout record a payment alongside the bill. Quick Sale QR checkout emits Payment Completed when Express acknowledges the saved sale and links the confirmed payment to its invoice ID. Standalone payments emit Payment Completed once the browser sees a fully paid record. An Udhaar invoice contributes billed revenue and outstanding credit, with no payment completion event at billing time.
- Browser instrumentation covers actions the app sees. A webhook received while all ANTARYA screens are closed can update MongoDB without a browser event. Use MongoDB reports for accounting and reconciliation.
- Customer purchase count and segmentation come from linked MongoDB invoices. Sample invoices are filtered before fan-out. Segment recency is evaluated by CRM reads, while Segment events report classification following a saved purchase.
- For buyer repeat purchase rate, divide unique customer IDs on Repeat Purchase by unique customer IDs on Bill Generated in the selected period. For the share of invoices from repeat buyers, divide Repeat Purchase events by linked Bill Generated events. Native retention and distinct-user reports use shop-owner identity.
- Revenue reports sum amount on Bill Generated. Payment reporting uses Payment Completed. Report declines with Payment Failed and API save attempts with Bill Save Failed.
- Public replay and heatmaps are PostHog-only optional signals, limited to the anonymous landing page. Product events from CRM and checkout remain available without recording those screens.
- Experiment metrics use only exposed carts with control or test recorded. Report completion per started cart and duration on successful carts. Abandonment is best effort, since a closed tab or lost network may prevent its delivery. Compare explicit abandon events against starts without a completion after the agreed observation window.
