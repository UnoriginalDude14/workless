<?php

namespace App\Services\StepRunner;

/**
 * A runner that must know which workspace the execution belongs to.
 *
 * The step contract stays `run(array $input, array $config)` on purpose: adding
 * a third parameter to the interface would make every configured runner — the
 * ones registered in `config/workless.php` — fail to load. A runner that has to
 * refuse cross-tenant work opts in here instead, and the service hands it the
 * parent execution's workspace before each `run()`.
 */
interface WorkspaceAware
{
    /**
     * Scope the next run to a workspace.
     *
     * Null means the caller has no tenant context: a scoped runner must treat
     * it as "nothing visible", not as "everything visible".
     */
    public function forWorkspace(?int $workspaceId): static;
}
