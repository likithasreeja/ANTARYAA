# ANTARYA Teacher Demonstration Guide

## Introduction

Product analytics measures how people use a product so the team can find confusing steps and check whether a change helps. ANTARYA uses it to answer questions such as how often owners move from finding an item to finishing a bill, which screens they revisit, and whether a shorter checkout helps.

We chose Mixpanel for event trends and flexible breakdowns, Amplitude for funnels and retention, and PostHog for usage analytics, privacy-controlled replay, and feature-flagged experiments. Each platform can analyze the same event names. The exercise makes their differences visible without inventing activity for any of them.

## Architecture and event workflow

1. React and Vite run the owner interface. An action such as selecting an item or opening a report emits a narrowly scoped product event.
2. For billing, Express validates the checkout. MongoDB commits the invoice, stock, and the linked customer updates together. Express returns the saved invoice ID, purchase count, and customer segment.
3. The browser analytics dispatcher takes that response, produces the relevant events, and queues each provider independently. Stable event IDs identify successful invoices and payments, and the owner has the same pseudonymous authenticated identity in all three tools.
4. MongoDB supplies the CRM and accounting figures. External dashboards measure observed product behavior. Buyer contact fields, authentication secrets, and typed search terms stay in the application. Buyer ID is a pseudonymous property, while the signed-in owner is the analytics user.

## Dashboard concepts

- **Conversion funnel** shows how many users progress through an ordered series of events. In ANTARYA, show Search → Add to Cart → Bill Generated → Payment Completed. If many carts start but few bills save, inspect checkout friction.
- **Retention** measures whether users return to a chosen action later. An owner who bills again next week is retained for the billing action. A buyer who makes an additional purchase is measured using the linked invoice and buyer ID.
- **Cohort** is a group defined by a shared trait or behavior, such as owners who signed up this month or owners who issued bills on multiple days.
- **Session replay** reconstructs a permitted browser interaction for diagnosing UI problems. The demo only permits an opt-in, masked public landing experience. Customer records, payment screens, and sign-in screens are outside recording scope.
- **A/B testing** assigns eligible traffic to two versions. The PostHog flag assigns control or test. Control shows the existing customer selection flow. Test uses one selector for both buyer mode and saved customers. Compare completed bills per opened checkout, time to success, and drop-off.

## Practical demonstration

1. Start at the deployed ANTARYA site. Use a clearly labeled test shop. Show the dashboard, then open Analytics Setup and send one connection test.
2. Open Quick Sale. Search for a known product, select it, create a test customer, and record a Cash bill without moving real money.
3. Make a second bill using the same buyer’s mobile number or select their existing profile. Show one CRM profile and two purchase history entries. Open the receipt.
4. Record an Udhaar bill and show the balance increase. Point out where the billed invoice is counted and where the still-unpaid amount is visible.
5. Once the owner connects all three projects, open their live event views. Locate Bill Generated in all three and compare event_id and invoice_id. Locate Customer Created for the first bill and Repeat Purchase for the second.
6. Show the dashboards after creating them in the authorized projects. Demonstrate one funnel step and one retention interval. Use actual observed counts.
7. Open the PostHog experiment after it is created. Demonstrate two test accounts that received different arms. Show the configured 50/50 split and explain how the metrics would be collected before interpreting results.

## Screenshots to capture

- ANTARYA Quick Sale with the test cart and the success screen
- CRM customer’s invoice history with contact fields redacted
- The same bill event in all three projects with the safe invoice ID visible
- One saved funnel and retention chart, using event names and date range in view
- PostHog flags and the two checkout variants, plus masked landing replay if approved
- Browser network panel showing only safe properties. Blur any token, cookie, or authorization header before presenting.

## Questions and answers

**Why do you count a bill without counting a payment?** A credit bill commits a sale and a balance due. Payment is counted after the app observes a confirmed settlement.

**How do you prevent double counting?** The billing API is transactional and idempotent. The browser deduplicates receipt acknowledgments and gives each provider a stable invoice or payment event ID.

**Can PostHog see names and numbers in CRM?** The explicit event schema excludes contact fields and typed input. Recording is restricted to the masked public landing screen.

**Why aren’t all customer totals computed in Mixpanel?** MongoDB records billing and credit. Product events explain observed workflows and can be blocked by a browser or missed when no screen watches a webhook.

**Which checkout won?** A 50/50 configuration is an assignment rule. A conclusion requires actual eligible traffic, adequate sample size, and a suitable analysis window.

## Speaking script

“ANTARYA helps kirana shops record sales and manage inventory and customer credit. Product analytics shows how owners use those features. When a customer buys something, our Express backend saves the invoice in MongoDB. The React app waits for that confirmation and then queues the same Bill Generated event for Mixpanel, Amplitude, and PostHog. The event has an invoice ID, amount, and payment method, without the buyer’s contact details.

“The customer’s next purchase is linked to the same CRM profile. The Repeat Purchase event reflects that stored history. A conversion funnel shows where owners leave the checkout process, and retention shows whether they return to bill again. Cohorts let us compare groups with similar behavior. PostHog can also show masked interactions on the public page and assign two checkout versions. We can measure whether the simpler version improves completion, but we need actual traffic before we can say which works better. A shopkeeper can use those results to decide where to simplify billing or training.”

## Conclusion

Demonstrate the saved invoice first, then its analytics event. When provider access or data is pending, show the implemented event plan and test evidence and label the external dashboard or experiment accordingly.
