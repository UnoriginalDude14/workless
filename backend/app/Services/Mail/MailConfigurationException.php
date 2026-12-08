<?php

namespace App\Services\Mail;

use RuntimeException;

/** A value the step was given cannot be read (a date, a port). */
class MailConfigurationException extends RuntimeException {}
