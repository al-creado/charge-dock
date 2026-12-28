package app.chargedock

/**
 * Recognises the phone's own "Charge to full this time" button on a notification, by its label.
 * Nothing OS's Charging Assistant posts it while the phone is paused at its charge limit. The match is deliberately
 * narrow: a button about charging to full, this time. Any other notification button is ignored.
 */
object ChargeAction {
    private val SPACES = Regex("[\\s\\u00a0\\u202f]+")   // line breaks and no-break spaces count as spaces

    fun isChargeToFull(label: CharSequence?): Boolean {
        val text = label?.toString()?.lowercase()?.replace(SPACES, " ")?.trim() ?: return false
        if (text.isEmpty() || text.length > 60) return false   // a button label, not a paragraph
        return "full this time" in text || "charge to full" in text || "charge fully" in text
    }
}
