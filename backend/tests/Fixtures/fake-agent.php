<?php

// A stand-in for the agent binary. It reads the arguments the runner gives it
// and behaves accordingly, so the test proves argv passing (never a shell
// string) and the runner's failure handling without calling a real model.
//
// The mode arrives through -m, which the runner accepts as a model name: the
// child's environment is deliberately stripped, so it cannot be an env var.
//
// The prompt is the argument that follows -z, read by position: it is no longer
// the last one now that -m may follow it.

$prompt = '';
$mode = 'ok';

foreach ($argv as $index => $argument) {
    if ($argument === '-z' && isset($argv[$index + 1])) {
        $prompt = $argv[$index + 1];
    }

    if ($argument === '-m' && isset($argv[$index + 1])) {
        $mode = $argv[$index + 1];
    }
}

if ($mode === 'fail') {
    fwrite(STDERR, 'fake agent exploded');
    exit(3);
}

if ($mode === 'slow') {
    sleep(5);
}

echo 'ANSWER:'.$prompt;
