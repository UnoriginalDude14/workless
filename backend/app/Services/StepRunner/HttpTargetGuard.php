<?php

namespace App\Services\StepRunner;

/**
 * Decides whether an `http_request` step may talk to a URL — and pins the
 * address it was allowed to reach.
 *
 * A workflow author is a member, not an operator: without a target check,
 * `http_request` is a request-forgery primitive that also reaches the instance
 * metadata endpoint and the private network. Checking the literal host is not
 * enough. The name is resolved, every resolved address is judged, and the
 * connection is pinned to one of them — otherwise a resolver that answers twice
 * (public, then loopback) walks straight through the gap.
 *
 * A self-hosted instance that needs to call its own LAN sets
 * `WORKLESS_HTTP_ALLOW_PRIVATE=true`; see the README's "Known limitations".
 */
final class HttpTargetGuard
{
    /**
     * Null when the URL may be called, or the reason it may not.
     */
    public static function rejection(string $url): ?string
    {
        return self::inspect($url)['rejection'];
    }

    /**
     * @return array{rejection: ?string, resolve: list<string>}
     *                                                          `resolve` carries the `CURLOPT_RESOLVE` entries for that URL: the
     *                                                          addresses that were checked, so the client dials them instead of asking
     *                                                          the resolver a second time. Empty for an IP literal, for a name that
     *                                                          does not resolve, or when the check is disabled.
     */
    public static function inspect(string $url): array
    {
        if ((bool) config('workless.http.allow_private', false)) {
            return ['rejection' => null, 'resolve' => []];
        }

        $parts = parse_url($url);

        if ($parts === false || empty($parts['scheme'])) {
            return self::refuse('The request URL is not a valid absolute URL.');
        }

        if (! in_array(strtolower($parts['scheme']), ['http', 'https'], true)) {
            return self::refuse('Only http:// and https:// URLs are allowed for an HTTP request.');
        }

        if (empty($parts['host'])) {
            return self::refuse('The request URL is not a valid absolute URL.');
        }

        $host = trim($parts['host'], '[]');

        // An IP literal is judged directly: nothing to resolve, nothing to pin.
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            return self::packedIsPrivate((string) inet_pton($host))
                ? self::refuse(self::privateMessage($host))
                : ['rejection' => null, 'resolve' => []];
        }

        // A host that is not a plain DNS name cannot be reasoned about, but curl
        // may still read it as an address (`2130706433`, `0x7f.0.0.1`, `127.1`,
        // `127.0.0.1.`). Refuse rather than guess.
        if (! self::isDnsName($host)) {
            return self::refuse("The URL host '{$host}' is not a plain DNS name; use a hostname or an IP literal.");
        }

        $addresses = self::addresses($host);

        // Fail closed: an empty answer used to mean "allowed", which let any
        // disagreement between this resolver and curl's pass through.
        if ($addresses === []) {
            return self::refuse("The URL host '{$host}' does not resolve; an HTTP request step refuses to call it.");
        }

        foreach ($addresses as $address) {
            if (! filter_var($address, FILTER_VALIDATE_IP)) {
                return self::refuse("The URL host '{$host}' resolved to something that is not an IP address; refusing to call it.");
            }

            if (self::packedIsPrivate((string) inet_pton($address))) {
                return self::refuse(self::privateMessage($address));
            }
        }

        $port = isset($parts['port'])
            ? (int) $parts['port']
            : (strtolower($parts['scheme']) === 'https' ? 443 : 80);

        $resolve = [];

        foreach ($addresses as $address) {
            $resolve[] = $host.':'.$port.':'.(str_contains($address, ':') ? '['.$address.']' : $address);
        }

        return ['rejection' => null, 'resolve' => $resolve];
    }

    /**
     * @return array{rejection: string, resolve: list<string>}
     */
    private static function refuse(string $reason): array
    {
        return ['rejection' => $reason, 'resolve' => []];
    }

    private static function privateMessage(string $address): string
    {
        return "The URL resolves to a private or reserved address ({$address}); an HTTP request step cannot reach it.";
    }

    /**
     * A plain hostname: letters, digits, hyphens, dot-separated, no trailing dot,
     * no numeric final label. Those two forms are addresses in disguise to a
     * resolver that accepts inet_aton syntax, and a trailing dot makes curl look
     * up a different key than the one we would pin.
     */
    private static function isDnsName(string $host): bool
    {
        if ($host === '' || strlen($host) > 253 || str_ends_with($host, '.')) {
            return false;
        }

        $labels = explode('.', $host);

        foreach ($labels as $label) {
            if ($label === '' || strlen($label) > 63) {
                return false;
            }

            if (! preg_match('/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i', $label)) {
                return false;
            }
        }

        return ! ctype_digit((string) end($labels));
    }

    /**
     * Every address the host resolves to.
     *
     * @return list<string>
     */
    private static function addresses(string $host): array
    {
        $found = [];

        foreach ((array) @gethostbynamel($host) as $ip) {
            if (is_string($ip)) {
                $found[] = $ip;
            }
        }

        foreach ((array) @dns_get_record($host, DNS_AAAA) as $record) {
            if (is_array($record) && ! empty($record['ipv6']) && is_string($record['ipv6'])) {
                $found[] = $record['ipv6'];
            }
        }

        return array_values(array_unique($found));
    }

    private static function packedIsPrivate(string $packed): bool
    {
        if (strlen($packed) === 16) {
            // :: and ::1
            if ($packed === str_repeat("\0", 16) || $packed === str_repeat("\0", 15)."\1") {
                return true;
            }

            $tail = substr($packed, 12);

            // IPv4-compatible (::/96), IPv4-mapped (::ffff:0:0/96) and NAT64
            // (64:ff9b::/96) all carry an IPv4 address: judge the address, not
            // the wrapper — `[::ffff:127.0.0.1]` is the loopback.
            if (substr($packed, 0, 12) === str_repeat("\0", 12)) {
                return self::packedIsPrivate($tail);
            }

            if (substr($packed, 0, 10) === str_repeat("\0", 10) && substr($packed, 10, 2) === "\xff\xff") {
                return self::packedIsPrivate($tail);
            }

            if (substr($packed, 0, 12) === "\x00\x64\xff\x9b".str_repeat("\0", 8)) {
                return self::packedIsPrivate($tail);
            }

            $first = ord($packed[0]);
            $second = ord($packed[1]);

            return $first === 0xFC                              // fc00::/7, unique local
                || $first === 0xFD
                || ($first === 0xFE && $second >= 0x80)         // fe80::/10 link-local + fec0::/10 site-local
                || $first === 0xFF;                             // ff00::/8, multicast
        }

        if (strlen($packed) === 4) {
            $first = ord($packed[0]);
            $second = ord($packed[1]);

            return $first === 0                                  // 0.0.0.0/8
                || $first === 10                                 // 10.0.0.0/8
                || $first === 127                                // 127.0.0.0/8
                || ($first === 169 && $second === 254)           // 169.254.0.0/16 (link-local, metadata)
                || ($first === 172 && $second >= 16 && $second <= 31) // 172.16.0.0/12
                || ($first === 192 && $second === 168)           // 192.168.0.0/16
                || ($first === 100 && $second >= 64 && $second <= 127) // 100.64.0.0/10 (CGNAT)
                || $first >= 224;                                // multicast and reserved
        }

        return true;
    }
}
