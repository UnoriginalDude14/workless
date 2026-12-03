<?php

namespace App\Services\StepRunner;

/**
 * A runner that can describe the configuration it reads.
 *
 * Optional on purpose: a third-party runner works without it, and its node is
 * then edited as raw JSON. Implementing it turns that JSON box into a real
 * form — the fields below are rendered by the builder's panel, the same way the
 * built-in steps are.
 *
 * Keys are what the runner reads from `$config`; `type` picks the widget.
 *
 * @return list<array{
 *     key: string,
 *     label?: string,
 *     type?: 'text'|'number'|'textarea'|'password'|'select',
 *     required?: bool,
 *     default?: mixed,
 *     placeholder?: string,
 *     help?: string,
 *     options?: list<array{value: string, label: string}>
 * }>
 */
interface DescribesConfig
{
    public function describe(): array;
}
