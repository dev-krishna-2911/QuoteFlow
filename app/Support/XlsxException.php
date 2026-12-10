<?php

namespace App\Support;

use RuntimeException;

/** An Excel file that cannot be read; the message is written for the user. */
final class XlsxException extends RuntimeException {}
