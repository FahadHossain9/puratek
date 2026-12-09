(function () {
    'use strict';

    const plainUrl = /https?:\/\/[^\s"'<>\\){}]+/gi;
    const encodedUrl = /https?%3A(?:%2F|\/){2}(?:(?!%22|%27|%3C|%3E|%7D|%5C)[^\s"'<>\\){}])+/gi;
    const imagePath = /\.(avif|gif|jpe?g|png|svg|webp|bmp|ico)$/i;
    const fixedHosts = new Set(['www.w3.org', 'schemas.microsoft.com', 'www.w3.org:80', 'fonts.googleapis.com', 'fonts.gstatic.com']);
    const list = Object.values;

    function readPack(input) {
        const pack = Array.isArray(input) ? input : [input];
        if (!pack.length || pack.length > 100) {
            throw new Error('Choose a FunnelKit export containing 1–100 workflows.');
        }
        for (const workflow of pack) {
            if (String(workflow?.data?.v) !== '2' || !workflow.meta?.title ||
                typeof workflow.meta.title !== 'string' || !workflow.step_data ||
                typeof workflow.step_data !== 'object') {
                throw new Error('This file is not a FunnelKit Automations (Next Gen) workflow export.');
            }
            for (const step of list(workflow.step_data)) {
                if (!step || (typeof step.data === 'string' && !JSON.parse(step.data))) {
                    throw new Error('A workflow step has invalid data.');
                }
            }
        }
        return pack;
    }

    function visitStrings(value, transform) {
        if (typeof value === 'string') return transform(value);
        if (Array.isArray(value)) return value.map(item => visitStrings(item, transform));
        if (value && typeof value === 'object') {
            return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visitStrings(item, transform)]));
        }
        return value;
    }

    function emailSteps(workflow) {
        return list(workflow.step_data).flatMap(step => {
            const data = typeof step.data === 'string' ? JSON.parse(step.data) : step.data;
            const email = data?.sidebarData?.bwfan_email_data;
            return email ? [{step, data, email}] : [];
        });
    }

    function parseUrl(raw, encoded) {
        try {
            const decoded = encoded ? decodeURIComponent(raw) : raw;
            return new URL(decoded.replace(/&(?:amp|#38);/gi, '&'));
        } catch {
            return null;
        }
    }

    function getReference(url) {
        if (!url || fixedHosts.has(url.hostname) || !/^https?:$/.test(url.protocol)) return null;
        const image = imagePath.test(url.pathname) || url.pathname.includes('/wp-content/uploads/');
        const key = new URL(url.href);
        for (const name of Array.from(key.searchParams.keys())) {
            if (/^utm_/i.test(name) || name === 'coupon') key.searchParams.delete(name);
        }
        if (image) key.search = url.search;
        return {key: key.href, image};
    }

    function scan(workflows) {
        const references = new Map();
        for (const workflow of workflows) {
            for (const {email} of emailSteps(workflow)) {
                visitStrings(email, value => {
                    for (const [pattern, encoded] of [[encodedUrl, true], [plainUrl, false]]) {
                        for (const match of value.matchAll(pattern)) {
                            const reference = getReference(parseUrl(match[0], encoded));
                            if (reference) references.set(reference.key, reference);
                        }
                    }
                    return value;
                });
            }
        }
        return Array.from(references.values()).sort((a, b) => Number(b.image) - Number(a.image) || a.key.localeCompare(b.key));
    }

    function replaceUrls(value, mapping, textTransform) {
        const both = new RegExp(encodedUrl.source + '|' + plainUrl.source, 'gi');
        let result = '';
        let previous = 0;
        for (const match of value.matchAll(both)) {
            const raw = match[0];
            const encoded = /^https?%3a/i.test(raw);
            const url = parseUrl(raw, encoded);
            const reference = getReference(url);
            const target = reference && mapping.get(reference.key);
            result += textTransform(value.slice(previous, match.index));
            previous = match.index + raw.length;
            if (!target) {
                result += raw;
                continue;
            }
            const next = new URL(target);
            if (!reference.image) {
                for (const [key, item] of url.searchParams) {
                    if (/^utm_/i.test(key) || key === 'coupon') {
                        if (!next.searchParams.has(key)) next.searchParams.set(key, textTransform(item));
                    }
                }
            }
            let rewritten = next.href;
            if (encoded) {
                rewritten = encodeURIComponent(rewritten);
                if (raw.includes('//')) rewritten = rewritten.replace(/%2F/g, '/');
            } else if (/&amp;/i.test(raw)) {
                rewritten = rewritten.replace(/&/g, '&amp;');
            } else if (/&#38;/i.test(raw)) {
                rewritten = rewritten.replace(/&/g, '&#38;');
            }
            result += rewritten;
        }
        return result + textTransform(value.slice(previous));
    }

    function replacements(pairs) {
        const rules = new Map(pairs.filter(([from, to]) => from && from !== to));
        const keys = Array.from(rules.keys()).sort((a, b) => b.length - a.length);
        if (!keys.length) return text => text;
        const expression = new RegExp(keys.map(key => key.replace(/[.*+?${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
        return text => text.split(/(\{\{[\s\S]*?\}\})/g).map((part, index) =>
            index % 2 ? part : part.replace(expression, match => rules.get(match))
        ).join('');
    }

    function prepare(workflows, mapping, pairs, configure = () => {}) {
        const transform = replacements(pairs);
        return workflows.map((original, index) => {
            const workflow = JSON.parse(JSON.stringify(original));
            // Standard Next Gen exports omit activation state.
            delete workflow.data.status;
            delete workflow.data.active;
            workflow.meta.title = transform(workflow.meta.title);
            for (const {step, data, email} of emailSteps(workflow)) {
                data.sidebarData.bwfan_email_data = visitStrings(email, value => replaceUrls(value, mapping, transform));
                step.data = typeof step.data === 'string' ? JSON.stringify(data) : data;
            }
            configure(workflow, index);
            return workflow;
        });
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {readPack, scan, prepare};
        return;
    }

    const root = document.getElementById('fkap');
    if (!root) return;

    let pack = [];
    let selection = [];
    let references = [];
    let sourceToken = 0;
    const $ = id => document.getElementById(id);
    const status = message => { $('fkap-status').textContent = message; };
    const destinationByReference = new Map();
    const destinationBrandByField = new Map();

    $('fkap-form').addEventListener('invalid', event => {
        const details = event.target.closest('details');
        if (details) details.open = true;
    }, true);

    function element(tag, content, attributes = {}) {
        const node = Object.assign(document.createElement(tag), attributes);
        if (content) node.textContent = content;
        return node;
    }

    function input(label, parent, attrs = {}) {
        const field = element('input', null, {className: 'regular-text', ...attrs});
        const row = element('p');
        const caption = element('label', label + ' ');
        caption.append(field);
        row.append(caption);
        parent.append(row);
        return field;
    }

    function remember(field, settings, key) {
        if (settings.has(key)) field.value = settings.get(key);
        field.addEventListener('input', () => settings.set(key, field.value));
        return field;
    }

    function section(title, intro, parent) {
        const panel = element('details', null, {open: true});
        panel.append(element('summary', title), element('p', intro));
        parent.append(panel);
        return panel;
    }

    function pickImage(field, thumbnail) {
        const frame = wp.media({
            title: 'Choose a replacement image',
            library: {type: 'image'},
            button: {text: 'Use image'},
            multiple: false
        });
        frame.on('select', () => {
            const attachment = frame.state().get('selection').first().toJSON();
            field.value = attachment.url;
            field.dispatchEvent(new Event('input'));
            thumbnail.src = attachment.sizes?.thumbnail?.url || attachment.url;
            thumbnail.hidden = false;
        });
        frame.open();
    }

    function httpUrl(value) {
        const url = parseUrl(value.trim(), false);
        if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) {
            throw new Error('Enter a complete http:// or https:// URL for each replacement.');
        }
        return url.href;
    }

    function defaults(reference) {
        const source = new URL(reference.key);
        const puratek = /^(?:www\.)?puratekpeptides\.com$/i.test(source.hostname);
        if (puratek && !source.hash && !source.search && source.pathname === '/') return fkapSettings.home;
        if (puratek && source.pathname === '/shop/' && !source.search && !source.hash) return fkapSettings.shop;
        return '';
    }

    function isPuratek(reference) {
        return /puratek/i.test(reference.key);
    }

    function loadWorkflows(raw) {
        pack = readPack(raw);
        const listPanel = $('fkap-workflows');
        listPanel.replaceChildren(element('h2', 'Choose workflows'));
        for (const [index, workflow] of pack.entries()) {
            const defaultOn = !/^TEST\b/i.test(workflow.meta.title) &&
                !/^Abandoned cart$/i.test(workflow.meta.title) && workflow.data.event !== 'crm_assigned_tag';
            input(workflow.meta.title, listPanel, {type: 'checkbox', value: String(index), checked: defaultOn, className: ''});
        }
        $('fkap-form').hidden = false;
        status(pack.length + ' workflows loaded.');
    }

    $('fkap-starter').addEventListener('click', async () => {
        const token = ++sourceToken;
        $('fkap-file').value = '';
        $('fkap-form').hidden = true;
        $('fkap-mapping').replaceChildren();
        status('Loading the Puratek starter pack…');
        try {
            const response = await fetch(fkapSettings.starter, {credentials: 'same-origin'});
            if (!response.ok) throw new Error('Could not load the starter pack. Reload the page and try again.');
            const value = await response.json();
            if (token === sourceToken) loadWorkflows(value);
        } catch (error) {
            if (token === sourceToken) status(error.message);
        }
    });

    $('fkap-file').addEventListener('change', async event => {
        const token = ++sourceToken;
        const file = event.target.files[0];
        $('fkap-form').hidden = true;
        $('fkap-mapping').replaceChildren();
        pack = [];
        if (!file) return status('');
        try {
            if (file.size > 20 * 1024 * 1024) throw new Error('Choose an export under 20 MB.');
            const value = await file.text();
            if (token === sourceToken) loadWorkflows(JSON.parse(value.replace(/^\uFEFF/, '')));
        } catch (error) {
            if (token === sourceToken) status(error.message);
        }
    });

    $('fkap-workflows').addEventListener('change', () => {
        $('fkap-mapping').replaceChildren();
        status('Customize the updated workflow selection to continue.');
    });

    $('fkap-configure').addEventListener('click', () => {
        selection = Array.from($('fkap-workflows').querySelectorAll('input:checked'), item => pack[Number(item.value)]);
        const panel = $('fkap-mapping');
        panel.replaceChildren();
        if (!selection.length) return status('Select at least one workflow.');
        references = scan(selection);
        status(selection.length + ' workflows selected.');
        const isStarter = references.some(item => /puratekpeptides\.com/i.test(item.key));
        const brand = section('Brand and email copy', 'These settings apply to every selected email. Add exact replacements for store-specific product names, offers, shipping terms, and other copy.', panel);
        const sourceBrand = isStarter ? null : input('Brand in source emails', brand);
        const sourceEmail = isStarter ? null : input('Support email in source emails', brand, {type: 'email'});
        const brandName = remember(input('Destination brand name', brand, {value: fkapSettings.brand}), destinationBrandByField, 'brand');
        const emailAddress = remember(input('Destination support email', brand, {type: 'email', value: fkapSettings.email}), destinationBrandByField, 'email');
        let phone;
        let hours;
        let couponCode;
        let couponPercent;
        if (isStarter) {
            phone = remember(input('Destination support phone (optional)', brand), destinationBrandByField, 'phone');
            hours = remember(input('Destination support hours (optional)', brand), destinationBrandByField, 'hours');
            const usesWelcome = selection.some(w => emailSteps(w).some(({email}) => JSON.stringify(email).includes('WELCOME10')));
            if (usesWelcome) {
                couponCode = remember(input('Welcome coupon code', brand, {required: true}), destinationBrandByField, 'code');
                couponPercent = remember(input('Welcome discount (%)', brand, {type: 'number', min: 1, max: 100, required: true, className: 'small-text'}), destinationBrandByField, 'discount');
                brand.append(element('p', 'Use a WooCommerce coupon that already exists at the destination and enter its actual discount.'));
            }
            brand.append(element('p', 'Review the original testimonials, shipping claims, COA copy, and chat instructions before using these emails for a different business.'));
        }
        brand.append(element('p', 'Optional exact text replacements, one per line. Use old text => new text.'));
        const extra = element('textarea', null, {rows: 5, cols: 75, placeholder: 'Old product name => Your product name'});
        extra.setAttribute('aria-label', 'Exact text replacements');
        brand.append(extra);
        remember(extra, destinationBrandByField, 'copy');

        const images = section('Images', 'Choose a local image from the Media Library or paste an image URL. A replacement applies wherever the same source image is used.', panel);
        const links = section('Links and products', 'Paste the destination URL for each old page or product. Existing UTM parameters are carried over.', panel);
        links.open = false;
        const fields = references.map(reference => {
            const area = reference.image ? images : links;
            const field = remember(input(reference.key, area, {type: 'url', value: defaults(reference), required: isPuratek(reference)}), destinationByReference, reference.key);
            if (reference.image) {
                const thumbnail = element('img', null, {hidden: true, width: 72, alt: 'Replacement image'});
                const button = element('button', 'Choose or upload image', {type: 'button', className: 'button'});
                button.addEventListener('click', () => pickImage(field, thumbnail));
                field.closest('p').append(' ', button, ' ', thumbnail);
            }
            return {reference, field};
        });

        const campaignSettings = new Map();
        for (const workflow of selection) {
            const tags = workflow.meta.event_meta?.tags;
            const stepSettings = [];
            if (Array.isArray(tags) && tags.length) {
                const campaign = section(workflow.meta.title, 'Use destination FunnelKit tag IDs. For campaigns with a fixed date or coupon, enter a new schedule and offer.', panel);
                const tagFields = tags.map(tag => input('Destination tag ID for ' + tag.name, campaign, {type: 'number', required: true, min: 1, step: 1, className: 'small-text'}));
                for (const step of list(workflow.step_data)) {
                    const stepData = typeof step.data === 'string' ? JSON.parse(step.data) : step.data;
                    const sidebar = stepData?.sidebarData;
                    const general = sidebar?.coupon_data?.general;
                    if (general && 'expiry' in general) {
                        const expiry = input('Generated coupon expiry', campaign, {type: 'date', required: true});
                        const amount = input('Generated coupon amount', campaign, {type: 'number', required: true, min: 0.01, step: 0.01, value: general.amount});
                        const minimum = input('Generated coupon minimum spend', campaign, {type: 'number', required: true, min: 0, step: 0.01, value: sidebar.coupon_data.restrictions?.min_spend || 0});
                        const prefix = input('Generated coupon prefix', campaign, {value: 'OFFER-'});
                        stepSettings.push({id: step.ID, expiry, amount, minimum, prefix, sourceAmount: String(general.amount), sourceMinimum: String(sidebar.coupon_data.restrictions?.min_spend || 0)});
                    }
                    if (sidebar?.type === 2 && sidebar.data?.date) {
                        const date = input('Campaign send date', campaign, {type: 'date', required: true});
                        stepSettings.push({id: step.ID, date});
                    }
                }
                campaignSettings.set(workflow, {tags: tagFields, steps: stepSettings});
            }
        }

        const review = element('p');
        const preview = element('select');
        preview.setAttribute('aria-label', 'Email to preview');
        for (const workflow of selection) for (const {step, email} of emailSteps(workflow)) {
            preview.append(element('option', workflow.meta.title + ' · ' + email.subject, {value: selection.indexOf(workflow) + ':' + step.ID}));
        }
        const previewButton = element('button', 'Preview email', {type: 'button', className: 'button'});
        const download = element('button', 'Download import JSON', {type: 'submit', className: 'button button-primary'});
        const importLink = element('a', 'Open FunnelKit Automations', {href: fkapSettings.kit});
        review.append(preview, ' ', previewButton, ' ', download, ' ', importLink);
        const frame = element('iframe', null, {hidden: true, title: 'Email preview'});
        frame.setAttribute('sandbox', '');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.style.cssText = 'width:100%;max-width:780px;height:620px;border:1px solid #c3c4c7;background:white';
        frame.hidden = true;
        panel.append(review, frame);

        function build(strict = true) {
            if (strict && !$('fkap-form').reportValidity()) throw new Error('Fill in the required destination fields.');
            const map = new Map(fields.filter(({field}) => field.value.trim()).map(({reference, field}) => [reference.key, httpUrl(field.value)]));
            const pairs = [];
            if (isStarter) {
                const brandValue = brandName.value.trim();
                const supportValue = emailAddress.value.trim();
                const siteHost = new URL(fkapSettings.home).hostname;
                if (!brandValue || !supportValue) throw new Error('Enter your destination brand name and support email.');
                pairs.push(
                    ['support@puratekpeptides.com', supportValue], ['puratekpeptides.com', siteHost],
                    ['Puratek Peptides', brandValue], ['Puratek Peptide', brandValue],
                    ['PURATEK', brandValue.toUpperCase()], ['Puratek', brandValue], ['puratek', brandValue],
                    ['702-518-4855', phone.value.trim()],
                    ['Monday–Friday · 9 AM–4 PM PST', hours.value.trim()],
                    ['Mon–Fri · 9 AM–4 PM PST', hours.value.trim()]
                );
                if (couponCode?.value && couponPercent?.value) {
                    if (!/^[A-Za-z0-9_-]+$/.test(couponCode.value)) throw new Error('Use letters, numbers, dashes, or underscores for the coupon code.');
                    pairs.push(['WELCOME10', couponCode.value]);
                    for (const phrase of ['10% off', '10% Off', '10% OFF', 'save 10%']) {
                        pairs.push([phrase, phrase.replace('10%', couponPercent.value + '%')]);
                    }
                }
            } else {
                if (sourceBrand.value.trim()) pairs.push([sourceBrand.value.trim(), brandName.value.trim()]);
                if (sourceEmail.value.trim()) pairs.push([sourceEmail.value.trim(), emailAddress.value.trim()]);
            }
            for (const line of extra.value.split(/\r?\n/).filter(line => line.trim())) {
                const split = line.indexOf('=>');
                if (split < 1 || !line.slice(0, split).trim()) throw new Error('Write each replacement as old text => new text.');
                pairs.push([line.slice(0, split).trim(), line.slice(split + 2).trim()]);
            }
            return selection.flatMap(workflow => {
                const settings = campaignSettings.get(workflow);
                const campaignPairs = [];
                if (settings) {
                    for (const step of settings.steps) if (step.amount) {
                        campaignPairs.push(['$' + step.sourceAmount, '$' + step.amount.value]);
                        if (step.sourceMinimum !== '0') campaignPairs.push(['$' + step.sourceMinimum, '$' + step.minimum.value]);
                    }
                }
                return prepare([workflow], map, [...pairs, ...campaignPairs], updated => {
                    if (!settings) return;
                    updated.meta.event_meta.tags.forEach((tag, i) => {
                        tag.id = String(settings.tags[i].value);
                        tag.name = 'Destination tag #' + tag.id;
                    });
                    for (const step of settings.steps) {
                        const node = updated.step_data[step.id];
                        const data = typeof node.data === 'string' ? JSON.parse(node.data) : node.data;
                        const sidebar = data.sidebarData;
                        if (step.date) {
                            const [year, month, day] = step.date.value.split('-');
                            sidebar.data.date = month + '/' + day + '/' + year;
                        } else {
                            Object.assign(sidebar.coupon_data.general, {
                                title: updated.meta.title,
                                expiry: step.expiry.value,
                                amount: Number(step.amount.value),
                                coupon_prefix: step.prefix.value
                            });
                            sidebar.coupon_data.restrictions.min_spend = Number(step.minimum.value);
                        }
                        node.data = typeof node.data === 'string' ? JSON.stringify(data) : data;
                    }
                });
            });
        }

        previewButton.addEventListener('click', () => {
            try {
                const [index, id] = preview.value.split(':');
                const result = build(false);
                const match = emailSteps(result[Number(index)]).find(item => String(item.step.ID) === id);
                frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: http: data:; style-src \'unsafe-inline\'"><div style="pointer-events:none">' + (match?.email.template || '') + '</div>';
                frame.hidden = false;
                status('Preview loaded. FunnelKit merge tags resolve when FunnelKit renders the message.');
            } catch (error) {
                status(error.message);
            }
        });

        $('fkap-form').onsubmit = event => {
            event.preventDefault();
            try {
                const result = build();
                const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(result)], {type: 'application/json'}));
                const file = element('a', null, {href: objectUrl, download: 'funnelkit-automations-for-' + new URL(fkapSettings.home).hostname + '.json'});
                file.click();
                window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
                status('JSON prepared. Import it in FunnelKit, verify the workflows are inactive, then preview and test before activating.');
            } catch (error) {
                status(error.message);
            }
        };
    });
})();
