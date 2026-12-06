<?php
/* Regression checks for explicit, privacy-safe publication of service catalog entries. */
$root = dirname(__DIR__);
$schema = file_get_contents($root . '/db.sql');
$migration = file_get_contents($root . '/admin/database_updates/4.4.14.php');
$save = file_get_contents($root . '/functions/products.php');
$form = file_get_contents($root . '/agent/modals/product/product_form.php');
$post = file_get_contents($root . '/agent/post/product.php');
$model = file_get_contents($root . '/api/v1/products/product_model.php');
$mcp = file_get_contents(dirname($root) . '/mcp/itflow_mcp_server/server.py');

$assertions = 0;
$assert = static function ($condition, $message) use (&$assertions) {
    $assertions++;
    if (!$condition) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};

$assert(str_contains($schema, '`product_public` tinyint(1) NOT NULL DEFAULT 0'), 'new catalog publication defaults to private');
$assert(str_contains($migration, "ADD COLUMN IF NOT EXISTS `product_public` tinyint(1) NOT NULL DEFAULT 0"), 'existing installs receive a private-by-default publication field');
$assert(str_contains($save, "type === 'service' && !empty(") && str_contains($save, "? 1 : 0"), 'only services can be published');
$assert(str_contains($save, "type !== 'service'") && str_contains($save, 'product_public = 0'), 'changing an entry to a product hides it');
$assert(str_contains($form, 'name="public"') && str_contains($form, 'Publicar en el catálogo de ChatterMate'), 'staff explicitly controls publication in Spanish');
$assert(str_contains($form, 'nunca el costo, las notas internas ni el tratamiento tributario'), 'publication form explains which internal data remains private');
$assert(str_contains($post, "\$in['public'] = !empty(\$_POST['public'])"), 'form checkbox is passed to the validated product save path');
$assert(str_contains($model, "'product_public' => 'public'") && str_contains($model, "['track_stock', 'public']"), 'API maps and parses publication as a boolean');
$assert(str_contains($mcp, 'product_public') && str_contains($mcp, 'product_archived_at'), 'public MCP filters by explicit visibility and active status');
$assert(str_contains($mcp, '"product_id": row.get("product_id")')
    && str_contains($mcp, '"name": row.get("product_name")')
    && str_contains($mcp, '"billing_frequency": row.get("product_frequency")')
    && !str_contains($mcp, '"cost": row.get'), 'public MCP returns only the customer-facing catalog fields');

echo "$assertions public service catalog assertions passed.\n";
