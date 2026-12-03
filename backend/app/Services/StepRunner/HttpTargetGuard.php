<?php

namespace App\Services\StepRunner;

/**
 * Decides whether an `http_request` step may talk to a URL.
 *
 * A workflow author is a member, not an operator: without a target check,
 * `http_request` is a request-forgery primitive that also reaches the instance
 * metadata endpoint and the private network. The check runs on the address that
 * will actually be contacted — a hostname is resolved first, because testing the
 * literal host would let `anything.example` resolve to 127.0.0.1.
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
        if ((bool) config('workless.http.allow_private', false)) {
            return null;
        }

        $parts = parse_url($url);

        if ($parts === false || empty($parts['scheme'])) {
            return 'The request URL is not a valid absolute URL.';
        }

        if (! in_array(strtolower($parts['scheme']), ['http', 'https'], true)) {
            return 'Only http:// and https:// URLs are allowed for an HTTP request.';
        }

        if (empty($parts['host'])) {
            return 'The request URL is not a valid absolute URL.';
        }

        foreach (self::addresses(trim($parts['host'], '[]')) as $address) {
            if (self::isPrivate($address)) {
                return "The URL resolves to a private or reserved address ({$address}); an HTTP request step cannot reach it.";
            }
        }

        return null;
    }

    /**
     * Every address the host resolves to. An unresolvable name yields an empty
     * list: the request itself will fail, and refusing here would break a fake
     * HTTP client in a test for a domain that never resolves.
     *
     * @return list<string>
     */
    private static function addresses(string $host): array
    {
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            return [$host];
        }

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

        return $found;
    }

    private static function isPrivate(string $ip): bool
    {
        $packed = @inet_pton($ip);

        // Unparseable: refuse rather than guess.
        if ($packed === false) {
            return true;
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

        if (strlen($packed) === 16) {
            // :: and ::1
            if ($packed === str_repeat("\0", 16) || $packed === str_repeat("\0", 15)."\1") {
                return true;
            }

            $first = ord($packed[0]);

            return $first === 0xFC                              // fc00::/7, unique local
                || $first === 0xFD
                || ($first === 0xFE && (ord($packed[1]) & 0xC0) === 0x80) // fe80::/10, link-local
                || $first === 0xFF;                             // ff00::/8, multicast
        }

        return true;
    }
}
