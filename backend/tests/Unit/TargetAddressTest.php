<?php

namespace Tests\Unit;

use App\Support\TargetAddress;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The address rule, shared by `http_request` and the steps that open their own
 * socket. It is worth its own tests: a miss here is a request-forgery primitive,
 * and the judgement is subtler than `str_starts_with($ip, '10.')`.
 */
class TargetAddressTest extends TestCase
{
    /**
     * @return array<string, array{string, bool}>
     */
    public static function addresses(): array
    {
        return [
            'loopback v4' => ['127.0.0.1', true],
            'loopback v6' => ['::1', true],
            'private 10/8' => ['10.1.2.3', true],
            'private 172.16/12' => ['172.20.0.5', true],
            'private 192.168/16' => ['192.168.1.10', true],
            'link-local metadata' => ['169.254.169.254', true],
            'CGNAT' => ['100.64.0.1', true],
            'unique local v6' => ['fd00::1', true],
            'multicast' => ['224.0.0.1', true],
            'v4-mapped loopback' => ['::ffff:127.0.0.1', true],
            'public v4' => ['8.8.8.8', false],
            'public v6' => ['2001:4860:4860::8888', false],
            'not an address' => ['example.com', true],
        ];
    }

    #[DataProvider('addresses')]
    public function test_is_private_judges_the_address_not_its_wrapper(string $ip, bool $expected): void
    {
        $this->assertSame($expected, TargetAddress::isPrivate($ip));
    }

    public function test_a_loopback_target_is_refused_with_the_words_the_operator_can_act_on(): void
    {
        $reason = TargetAddress::refusal('127.0.0.1');

        $this->assertNotNull($reason);
        $this->assertStringContainsString('private or reserved', $reason);
        $this->assertStringContainsString('127.0.0.1', $reason);
    }

    public function test_a_literal_in_disguise_is_refused_rather_than_guessed(): void
    {
        // These are addresses to inet_aton and names to nobody else.
        $this->assertNotNull(TargetAddress::refusal('2130706433'));
        $this->assertNotNull(TargetAddress::refusal('0x7f.0.0.1'));
        $this->assertNotNull(TargetAddress::refusal('127.1'));
    }

    public function test_a_public_literal_is_allowed(): void
    {
        $this->assertNull(TargetAddress::refusal('203.0.113.10'));
    }

    public function test_only_a_loopback_or_private_target_counts_as_private(): void
    {
        $this->assertTrue(TargetAddress::allResolvedArePrivate('127.0.0.1'));
        $this->assertTrue(TargetAddress::allResolvedArePrivate('10.0.0.5'));
        $this->assertFalse(TargetAddress::allResolvedArePrivate('203.0.113.10'));
        $this->assertFalse(TargetAddress::allResolvedArePrivate(''));
    }
}
