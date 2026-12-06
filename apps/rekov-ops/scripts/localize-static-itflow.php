<?php
declare(strict_types=1);

/**
 * Wrap exact, reviewed Spanish UI labels in first-party ITFlow PHP templates.
 * Database values and dynamically emitted text are never passed to the translator.
 * Usage: php localize-static-itflow.php --write
 */
$root = dirname(__DIR__) . '/itflow';
require $root . '/functions/rekov_i18n.php';
$write = in_array('--write', $argv, true);
$reportMissing = in_array('--report-missing', $argv, true);
$missingLabels = [];
$roots = ['admin', 'agent', 'client', 'guest', 'includes', 'setup'];
$files = 0;
$matches = 0;
$changedFiles = 0;

function translateHtmlChunk(string $html, bool &$skip, array &$missingLabels, bool $reportMissing): array
{
    $count = 0;
    $parts = preg_split('~(<[^>]*>)~s', $html, -1, PREG_SPLIT_DELIM_CAPTURE);
    foreach ($parts as &$part) {
        if ($part === '') continue;
        if ($part[0] === '<') {
            if (preg_match('~^</(script|style|textarea|pre|code|svg)\b~i', $part, $m)) {
                $skip = false;
            } elseif (preg_match('~^<(script|style|textarea|pre|code|svg)\b~i', $part)) {
                $skip = true;
            }
            if (!$skip && !str_contains($part, '<?')) {
                $part = preg_replace_callback(
                    '~\b(placeholder|title|aria-label|alt|data-confirm-title|data-confirm-text|data-confirm-button)="([^"<>]*)"~i',
                    static function (array $m) use (&$count, &$missingLabels, $reportMissing): string {
                        $decoded = html_entity_decode($m[2], ENT_QUOTES | ENT_HTML5, 'UTF-8');
                        if ($decoded === '') return $m[0];
                        if (rekovT($decoded) === $decoded) {
                            if ($reportMissing && isPlainUiCandidate($decoded)) $missingLabels[trim($decoded)] = ($missingLabels[trim($decoded)] ?? 0) + 1;
                            return $m[0];
                        }
                        $count++;
                        return $m[1] . '="<?= escapeHtml(rekovT(' . var_export($decoded, true) . ')) ?>"';
                    },
                    $part
                );
            }
            continue;
        }
        if ($skip || trim($part) === '') continue;
        $decoded = html_entity_decode(trim($part), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $translated = rekovT($decoded);
        if ($translated === $decoded) {
            if ($reportMissing && isPlainUiCandidate($decoded)) $missingLabels[$decoded] = ($missingLabels[$decoded] ?? 0) + 1;
            continue;
        }
        $leading = substr($part, 0, strlen($part) - strlen(ltrim($part)));
        $trailing = substr($part, strlen(rtrim($part)));
        $literal = var_export($decoded, true);
        $part = $leading . '<?= escapeHtml(rekovT(' . $literal . ')) ?>' . $trailing;
        $count++;
    }
    unset($part);
    return [implode('', $parts), $count];
}

function isPlainUiCandidate(string $value): bool
{
    $value = trim($value);
    if (mb_strlen($value) <= 1
        || strpbrk($value, '<>')
        || str_contains($value, '<?')
        || preg_match('/["=&?;_<>$`]/u', $value)) {
        return false;
    }
    if (!preg_match('/^[\p{L}\p{N}\s.,:;!?()\x27\x{2019}\x{2013}\x{2014}\x{2026}\x{00B7}\/%+-]+$/u', $value)) {
        return false;
    }
    $words = preg_split('/\s+/u', $value, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    return count($words) >= 3 || (bool) preg_match('/^\p{Lu}/u', $value);
}

foreach ($roots as $relative) {
    $directory = $root . '/' . $relative;
    if (!is_dir($directory)) continue;
    $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS));
    foreach ($iterator as $file) {
        if (!$file->isFile() || $file->getExtension() !== 'php') continue;
        $path = $file->getPathname();
        $source = file_get_contents($path);
        if ($source === false) continue;
        $tokens = token_get_all($source);
        $out = '';
        $localCount = 0;
        $skip = false;
        foreach ($tokens as $token) {
            if (is_array($token) && $token[0] === T_INLINE_HTML) {
                [$html, $translated] = translateHtmlChunk($token[1], $skip, $missingLabels, $reportMissing);
                $out .= $html;
                $localCount += $translated;
            } else {
                $out .= is_array($token) ? $token[1] : $token;
            }
        }
        $files++;
        if ($localCount === 0 || $out === $source) continue;
        $matches += $localCount;
        $changedFiles++;
        if ($write && file_put_contents($path, $out) === false) {
            fwrite(STDERR, "Failed writing $path\n");
            exit(1);
        }
    }
}
printf("Scanned %d UI templates; %d reviewed labels in %d files%s.\n", $files, $matches, $changedFiles, $write ? ' translated' : ' would be translated');
if ($reportMissing && $missingLabels) {
    arsort($missingLabels);
    fwrite(STDERR, "Untranslated static UI labels (frequency, label):\n");
    foreach (array_slice($missingLabels, 0, 500, true) as $label => $frequency) {
        fwrite(STDERR, sprintf("%4d  %s\n", $frequency, $label));
    }
}
