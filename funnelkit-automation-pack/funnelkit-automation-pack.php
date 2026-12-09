<?php
/**
 * Plugin Name: FunnelKit Automation Pack
 * Description: Prepare reusable FunnelKit automation exports with local branding, media, and store links.
 * Version: 1.4.1
 * Requires at least: 6.2
 * Requires PHP: 7.4
 */

defined('ABSPATH') || exit;


add_action('admin_menu', static function () {
    $hook = add_management_page(
        'FunnelKit Automation Pack',
        'FunnelKit Automation Pack',
        'manage_options',
        'fkap-automation-pack',
        'fkap_render_page'
    );

    add_action('load-' . $hook, static function () {
        add_action('admin_enqueue_scripts', 'fkap_enqueue_assets');
    });
});

function fkap_enqueue_assets() {
    wp_enqueue_media();
    wp_enqueue_style('fkap-admin', plugins_url('admin.css', __FILE__), [], '1.4.1');
    wp_enqueue_script('fkap-pack', plugins_url('pack.js', __FILE__), ['jquery', 'media-editor'], '1.4.1', true);
    wp_localize_script('fkap-pack', 'fkapSettings', [
        'home' => home_url('/'),
        'shop' => function_exists('wc_get_page_permalink') ? wc_get_page_permalink('shop') : '',
        'brand' => get_bloginfo('name'),
        'email' => get_option('woocommerce_email_from_address') ?: get_option('admin_email'),
        'kit' => admin_url('admin.php?page=autonami&path=/automations'),
        'starter' => add_query_arg([
            'action' => 'fkap_starter',
            '_ajax_nonce' => wp_create_nonce('fkap_starter'),
        ], admin_url('admin-ajax.php')),
    ]);
}

add_action('wp_ajax_fkap_starter', static function () {
    check_ajax_referer('fkap_starter');
    if (!current_user_can('manage_options')) {
        wp_die('Forbidden', '', ['response' => 403]);
    }
    nocache_headers();
    header('Content-Type: application/json; charset=UTF-8');
    $starter = require __DIR__ . '/starter.php';
    if (!is_string($starter)) {
        wp_die('The bundled starter pack could not be decoded.', '', ['response' => 500]);
    }
    echo $starter;
    exit;
});

function fkap_render_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    ?>
    <div class="wrap" id="fkap">
        <h1>FunnelKit Automation Pack</h1>
        
        <p>Rebrand a FunnelKit Automations export for this WooCommerce site. Download the prepared file and import it through FunnelKit.</p>
        <p><button type="button" class="button button-primary" id="fkap-starter">Use Puratek starter pack</button></p>
        <p><label for="fkap-file"><strong>FunnelKit workflow JSON</strong></label>
            <input id="fkap-file" type="file" accept=".json,application/json"></p>
        <p id="fkap-status" role="status" aria-live="polite"></p>
        <form id="fkap-form" hidden>
            <div id="fkap-workflows"></div>
            <p><button type="button" class="button" id="fkap-configure">Customize selected workflows</button></p>
            <div id="fkap-mapping"></div>
        </form>
    </div>
    <?php
}




