<?php

namespace App\Services\Mail;

use RuntimeException;

/** The step needs a mailbox and the workspace has none connected. */
class MailNotConfiguredException extends RuntimeException {}
