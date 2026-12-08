<?php

namespace App\Support;

/**
 * Judges an address a step wants to reach, whoever opens the socket.
 *
 * `HttpTargetGuard` wrote this rule for `http_request` and pins the answer with
 * `CURLOPT_RESOLVE`. The steps that open their own connection — `mail_list`,
 * `mail_fetch`, and the HTTP clients of `image` and `whatsapp_message` — cannot
 * pin anything, but they must not be a hole either: a workflow author is a
 * member, not an operator, so the same addresses are refused.
 *
 * What lives here is the judgement only: every resolved address is checked, not
 * the literal host, because a resolver that answers twice (public, then
 * loopback) otherwise walks through the gap. Whether a private address is
 * allowed is the operator's call, and that belongs to the caller.
 */
final class TargetAddress
{
    /**
     * True when the address is loopback, private, link-local, CGNAT, multicast
     * or otherwise reserved — the addresses a request-forgery primitive wants.
     */
    public static function isPrivate(string $ip): bool
    {
        if (! filter_var($ip, FILTER_VALIDATE_IP)) {
            return true;
        }

        return self::packedIsPrivate((string) inet_pton($ip));
    }

    /**
     * Null when the host may be reached, or the sentence that says why not.
     *
     * An unresolved name is refused: an empty answer used to mean "allowed",
     * which let any disagreement between our resolver and the client's pass.
     */
    public static function refusal(string $host): ?string
    {
        $host = trim($host, '[] ');

        if ($host === '') {
            return 'The target host is empty.';
        }

        if (filter_var($host, FILTER_VALIDATE_IP)) {
            return self::isPrivate($host) ? self::privateMessage($host) : null;
        }

        if (! self::isDnsName($host)) {
            return "The host '{$host}' is not a plain DNS name; use a hostname or an IP literal.";
        }

        $addresses = self::addresses($host);

        if ($addresses === []) {
            return "The host '{$host}' does not resolve; a step refuses to call it.";
        }

        foreach ($addresses as $address) {
            if (! filter_var($address, FILTER_VALIDATE_IP)) {
                return "The host '{$host}' resolved to something that is not an IP address; refusing to call it.";
            }

            if (self::isPrivate($address)) {
                return self::privateMessage($address);
            }
        }

        return null;
    }

    /**
     * True when the host resolves, and every address it resolves to is private
     * or loopback.
     *
     * Used for the one decision that must not follow the operator's opt-in: a
     * password sent in clear is only ever acceptable to a machine on the same
     * private network.
     */
    public static function allResolvedArePrivate(string $host): bool
    {
        $host = trim($host, '[] ');

        if (filter_var($host, FILTER_VALIDATE_IP)) {
            return self::isPrivate($host);
        }

        if (! self::isDnsName($host)) {
            return false;
        }

        $addresses = self::addresses($host);

        if ($addresses === []) {
            return false;
        }

        foreach ($addresses as $address) {
            if (! filter_var($address, FILTER_VALIDATE_IP) || ! self::isPrivate($address)) {
                return false;
            }
        }

        return true;
    }

    /**
     * @return list<string>
     */
    public static function addresses(string $host): array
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

    public static function privateMessage(string $address): string
    {
        return "The target resolves to a private or reserved address ({$address}); a step cannot reach it.";
    }

    /**
     * A plain hostname: letters, digits, hyphens, dot-separated, no trailing dot,
     * no numeric final label. Those two forms are addresses in disguise to a
     * resolver that accepts inet_aton syntax, and a trailing dot makes a client
     * look up a different key than the one we would pin.
     */
    public static function isDnsName(string $host): bool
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
