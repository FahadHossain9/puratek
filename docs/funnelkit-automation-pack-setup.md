# FunnelKit Automation Pack setup guide

## What the pack does

The companion plugin prepares a FunnelKit Automations Next Gen JSON export for a different WooCommerce site. FunnelKit performs the batch import, edits and previews the emails, processes workflows, and sends mail through the destination site's mailer.

**Every imported workflow must be Inactive before configuration and testing.** The companion removes top-level activation flags from the export and has no activation, contact enrollment, scheduling or mail-sending code. The standard native import produced inactive workflows in the verified Receptor FunnelKit 3.9.0.2 setup. Check the result on your installed version. Do not start a live import if your version's behaviour has not been checked on staging.

## 1. Install on a new WordPress site

1. Start with staging or a clean development site. Take a database backup if the site already has workflows.
2. Install WordPress 6.2 or newer and PHP 7.4 or newer with zlib. Use an administrator account and a modern browser.
3. Install and configure WooCommerce, then install FunnelKit Automations and the edition/add-ons required for the source workflows. The Pro features used by the source may include WooCommerce triggers, coupon actions and the Visual Email Builder. Check the destination licence and open **FunnelKit Automations → Automations**.
4. Download this GitHub branch, extract it and create a ZIP of the **funnelkit-automation-pack** folder. The ZIP must contain that folder as its top-level directory and **funnelkit-automation-pack.php** directly inside. Do not upload the full repository ZIP to WordPress.
5. In **Plugins → Add New → Upload Plugin**, choose the plugin ZIP, click **Install Now**, then **Activate Plugin**. This activates the companion plugin only.
6. Confirm that **Tools → FunnelKit Automation Pack** opens and displays **Use Puratek starter pack** and the JSON file picker.

## 2. Connect FunnelKit and batch-import automations

The companion and FunnelKit run in the same WordPress installation. There is no cross-site API token or connection wizard.

1. In the source site, go to **FunnelKit Automations → Automations**. Use **Export All**, or select workflows and click **Export**. Download the JSON. Use a current export when the source site has changed since the bundled snapshot.
2. In the destination site's companion, click **Use Puratek starter pack** or select the exported JSON. The starter contains all eight source workflows. It preselects the five recurring workflows and leaves the older inactive cart, dated $20 campaign, and test workflow unchecked. You can select every workflow when you need their definitions on the destination, and keep the test and duplicate cart workflows inactive.
3. Click **Customize selected workflows**. Complete the brand, images, links, coupons and tags, then click **Download import JSON**. Save a copy with your deployment notes.
4. Open **FunnelKit Automations → Automations → Import** and choose the prepared JSON. Selecting the file starts FunnelKit's automatic batch import of the selected workflows and their embedded Send Email templates. The companion plugin does not silently import on activation. Standalone saved templates and broadcast campaigns use their respective FunnelKit export/import workflows.
5. Check the imported workflow count and **Inactive** status in the automation list. Compare titles and triggers against the source. Avoid a second import unless you intend to create another copy. Confirm which version is authoritative before activating any equivalent automation.

The **Puratek starter** was captured from FunnelKit Automations 3.8.5.2. The Receptor deployment used FunnelKit 3.9.0.2. For other versions, verify the import and Visual Builder on staging first. [FunnelKit export](https://www.funnelkit.com/docs/autonami-2/automations/export/) · [FunnelKit import](https://www.funnelkit.com/docs/autonami-2/automations/import/)

## 3. Configure, test and activate manually

1. Open **FunnelKit Automations → Settings**. Set the destination business name and approved mailing address. Confirm the From name, From email and Reply-To through the site's existing mailer and ensure the sending domain is configured.
2. Open each imported **Workflow**. Compare its trigger, run frequency, delay units, scheduled time and timezone, decision branches, WooCommerce statuses, and Send Email steps with the source. Configure actual destination requirements. Confirm every source-specific reference, including forms, lists, tags, product conditions, coupons, webhooks and third-party integration actions. The wizard maps its supported fields and email URLs. It does not remap arbitrary integration IDs.
3. Connect the destination signup to FunnelKit. Verify an actual opt-in produces a subscribed contact for Welcome. Confirm Cart Abandoned capture and eligibility, the configured order statuses for Post Purchase, and prior-order windows for Cross-Sell and Winback. Check the destination time zone for scheduled triggers and verify any overlap in eligibility between timed workflows.
4. Check local coupons against WooCommerce. Verify value, expiry, minimum spend, scope and usage limits. For a fixed-date campaign, enter new dates and actual destination tag IDs. Reuse an existing one-time code mechanism through approved local copy if the source used a shared code and the destination uses personal codes.
5. In each **Send Email → Preview and Test**, check desktop and mobile. Verify image loads, logo sizing, headings, product cards, product links, support details, cart recovery, account links, preferences, unsubscribe, and personalization with a fallback. Review local shipping, support, offer and product claims.
6. Use a controlled staging mailbox and staging WooCommerce orders/carts. Use a local test subscriber for Welcome. Simulate the appropriate order age or use staging-only shorter waits to verify Cross-Sell and Winback. Inspect FunnelKit Contact Activity and mail logs. Restore production wait settings before go-live.
7. Keep live production workflows Inactive until QA is signed off. Turn one workflow on manually in FunnelKit, then monitor its enrollment and mail logs. For an existing cart flow, plan how to handle already queued contacts and avoid two active processes for the same event.
8. If a workflow misbehaves, deactivate it in FunnelKit and inspect queued contacts before replacing anything. Restore the previous approved version from the saved export or the WordPress backup, as appropriate.

## 4. Create the destination image system

Use the branch's [image creation kit](../image-creation-kit/START-HERE.md). Read **START-HERE.md**, **brand-config.json**, **CAMPAIGN-BRIEF.md** and the referenced images before generating. Use the historical prompts for scene ideas such as a welcome presentation, cart, dispatch, batch documentation, catalogue and winback.

1. Create a destination brand configuration with its name, email-safe colours, supported logo variants and actual product photographs. Keep Puratek artwork as a composition and lighting reference only.
2. Write a scene brief for each required image. Specify real product identity, hero composition, brand palette, visual crop, and where the email will use it. Keep headline, calls to action and discount copy editable in the email body.
3. Give the kit and the actual reference files to an image-capable tool. Ask for distinct compositions and exact prompts. Verify the resulting logo, product label, size, colours, composition and absence of invented claims against the source photos. Use the approved catalogue image whenever a generated product label needs correction.
4. Keep the high-resolution master. Export a balanced, compressed 1200 × 800 JPG for hero photography, PNG for transparent logo assets, and suitable product-card images. Record the asset filename, prompt, references and alt text.
5. Upload approved assets through the destination WordPress Media Library. Use public HTTPS media URLs accessible from an email client. Check that images load when signed out. Avoid linking to local files, GitHub private assets, or URLs that need WordPress authentication.

## 5. Migrate email designs and branding

| Source item | Destination action |
| --- | --- |
| Trigger, waits and branches | Imported with the workflow. Review site-specific references and timezone. |
| Send Email subject, editor content and generated HTML | Embedded in native workflow JSON. The wizard updates supported references in both stored HTML and editable Visual Builder content. Preview and save in FunnelKit to verify editor compatibility. |
| Logo, banners, product images | For each scanned source image, pick or upload the destination asset in the WordPress Media Library or supply a destination URL. A shared source-image mapping applies across the selected emails. |
| Product cards, shop, documentation and support links | Map to real destination pages and product listings. Tracking parameters are carried through. Static product names, claims, alt text and supporting copy require editorial review. |
| Brand name, support details, colours and copy | Enter destination brand and support values. Use exact text replacements for recurring copy or colour values and the FunnelKit editor for page-specific changes. Keep Receptor or Puratek styling only when it belongs to the destination. |
| Dynamic cart and customer fields | FunnelKit resolves merge tags at runtime. Verify them with realistic staging data rather than replacing them by hand. |
| Footer | Verify destination logo, support details, mailing address, preferences and unsubscribe. Remove source-specific social links or map them to the real destination profiles. |
| Contacts, orders, mail credentials, products and queued jobs | Managed in the destination environment separately. A workflow export is not a database or customer migration. |

### Handoff record

Record the source export date and FunnelKit version, the destination versions and timezone, mapped assets and URLs, the workflow statuses and expected triggers, the test mailbox results, and the approved activation order. The companion release is portable. The one-off Receptor migration code and database-specific step IDs are kept outside this GitHub package.
