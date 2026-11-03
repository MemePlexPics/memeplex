# OCR queue processing

OCR must acknowledge and skip queued images whose local input file no longer
exists, then continue processing the next image. Permission errors and temporary
OCR failures must leave the message available for retry.
